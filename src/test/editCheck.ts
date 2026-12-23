/**
 * Makes one edit at a time and saves, to find edits that a save loses or that
 * change something else in the file.
 *
 * This is the second half of a pair. Opening and saving a file untouched
 * (the saveKeepsFileValues and shippedValues tests) finds values lost on open.
 * This cannot: a value that never made it into the graph is not there to edit.
 */
import type { Edge, Node } from "@xyflow/react";
import { getDefaults } from "@/schema/defaults";
import { getNodeFields } from "@/schema/schemaLoader";
import { normalizeExport, normalizeImport } from "@/utils/fileTypeDetection";
import { graphToJson } from "@/utils/graphToJson";
import { hytaleToInternalBiome } from "@/utils/hytaleToInternal";
import { internalToHytaleBiome } from "@/utils/internalToHytale";
import { jsonToGraph } from "@/utils/jsonToGraph";
import { normalizeMaterialSectionNodeTypes } from "@/utils/materialSectionNodes";
import { buildPropEntryFromSection, buildPropSectionGraph, readPropMeta } from "@/utils/propSectionAssets";
import { sanitizeGraphNodesAndEdges } from "@/utils/sanitizeGraphNodes";

type Json = Record<string, unknown>;
type Leaf = string | number | boolean | null;
export interface Section { nodes: Node[]; edges: Edge[] }
type Sections = Record<string, Section>;

/** A file as the editor holds it: one graph per section, and the way it is saved. */
export interface OpenFile {
  name: string;
  sections: Sections;
  save: (sections: Sections) => unknown;
}

export type EditProblemKind =
  /** The saved file is the same as before the edit. */
  | "lost"
  /** The saved file changed, but not to the value that was entered. */
  | "other value"
  /** The value was saved, and something else in the file changed with it. */
  | "also changed"
  | "threw";

export interface EditProblem {
  kind: EditProblemKind;
  /** Node type and field, or node type and port. List indexes are written as #. */
  place: string;
  detail: string;
}

const BIOME_SECTIONS = ["MaterialProvider", "EnvironmentProvider", "TintProvider"] as const;

function graphOf(part: unknown, field?: string): Section {
  const { nodes, edges } = jsonToGraph(part as Parameters<typeof jsonToGraph>[0], 0, 0, "g", field);
  return { nodes, edges };
}

/** Opens one of the game's files as the editor does. Null for a kind this check does not cover. */
export function openGameFile(name: string, json: Json): OpenFile | null {
  if (json.Type === "NoiseRange") return null;
  const terrain = json.Terrain as Json | undefined;
  if (!terrain?.Density) {
    if (!json.Type) return null;
    return {
      name,
      sections: { Root: graphOf(normalizeImport(structuredClone(json))) },
      save: ({ Root }) => normalizeExport(graphToJson(Root.nodes, Root.edges) as never),
    };
  }

  const { wrapper } = hytaleToInternalBiome(structuredClone(json)) as unknown as { wrapper: Json };
  const sections: Sections = { Terrain: graphOf((wrapper.Terrain as Json).Density, "Terrain") };
  for (const key of BIOME_SECTIONS) {
    if ((wrapper[key] as Json | undefined)?.Type) sections[key] = graphOf(wrapper[key], key);
  }
  if (sections.MaterialProvider) {
    sections.MaterialProvider.nodes = normalizeMaterialSectionNodeTypes(sections.MaterialProvider.nodes);
  }
  const props = (wrapper.Props as Json[] | undefined) ?? [];
  props.forEach((raw, i) => {
    const graph = buildPropSectionGraph(raw, `prop_${i}`);
    sections[`Props[${i}]`] = sanitizeGraphNodesAndEdges(graph.nodes, graph.edges);
  });

  return {
    name,
    sections,
    save: (edited) => {
      const out: Json = structuredClone(wrapper);
      out.Terrain = { ...(out.Terrain as Json), Density: graphToJson(edited.Terrain.nodes, edited.Terrain.edges) };
      for (const key of BIOME_SECTIONS) {
        if (edited[key]) out[key] = graphToJson(edited[key].nodes, edited[key].edges) ?? out[key];
      }
      out.Props = props.map((raw, i) => {
        const section = edited[`Props[${i}]`];
        return buildPropEntryFromSection(section.nodes, section.edges, readPropMeta(raw));
      });
      const nodesBySection = Object.fromEntries(Object.entries(edited).map(([key, section]) => [key, section.nodes]));
      return internalToHytaleBiome(out, nodesBySection);
    },
  };
}

/** One node fresh from the palette, as the only node in a file. Covers types the game's files never use. */
export function openPaletteNode(typeKey: string): OpenFile {
  const bareType = typeKey.includes(":") ? typeKey.slice(typeKey.indexOf(":") + 1) : typeKey;
  const node: Node = {
    id: "palette-node",
    type: typeKey,
    position: { x: 0, y: 0 },
    data: { type: bareType, fields: structuredClone(getDefaults(typeKey)) },
  };
  return {
    name: `palette ${typeKey}`,
    sections: { Root: { nodes: [node], edges: [] } },
    save: ({ Root }) => normalizeExport(graphToJson(Root.nodes, Root.edges) as never),
  };
}

function fieldsOf(node: Node): Json {
  return ((node.data as Json | undefined)?.fields as Json | undefined) ?? {};
}

/** Every plain value under `value` with its path. Ids and editor-only keys are skipped: a save renews them. */
function leaves(value: unknown, path: string[] = [], out: [string[], Leaf][] = []): [string[], Leaf][] {
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (!key.startsWith("$") && !key.startsWith("_")) leaves(child, [...path, key], out);
    }
  } else {
    out.push([path, value as Leaf]);
  }
  return out;
}

function flatten(saved: unknown): Map<string, Leaf> {
  return new Map(leaves(JSON.parse(JSON.stringify(saved ?? null))).map(([path, value]) => [path.join("."), value]));
}

function setAt(target: Json, path: string[], value: Leaf) {
  let at = target;
  for (const key of path.slice(0, -1)) at = at[key] as Json;
  at[path[path.length - 1]] = value;
}

const same = (a: unknown, b: unknown) =>
  a === b || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1e-6);
const shapeOf = (path: string[]) => path.map((key) => (/^\d+$/.test(key) ? "#" : key)).join(".");
const tail = (key: string) => key.split(".").slice(-3).join(".");

/**
 * Edits each kind of place (a field of a node type, or a port of a node type)
 * up to `perPlace` times across the files, and reports every edit the save
 * did not keep exactly.
 */
export function findEditProblems(files: OpenFile[], perPlace = 2): { edits: number; places: number; problems: EditProblem[] } {
  // A name or a choice is changed to another value seen in the same place, so the edit stays valid.
  const seen = new Map<string, Set<string>>();
  for (const file of files) {
    for (const section of Object.values(file.sections)) {
      for (const node of section.nodes) {
        for (const [path, value] of leaves(fieldsOf(node))) {
          if (typeof value !== "string" || value === "") continue;
          const key = `${node.type}.${shapeOf(path)}`;
          const values = seen.get(key) ?? new Set<string>();
          if (values.size < 6) values.add(value);
          seen.set(key, values);
        }
      }
    }
  }

  const tries = new Map<string, number>();
  const problems: EditProblem[] = [];
  let edits = 0;

  for (const file of files) {
    let unedited: Map<string, Leaf> | null = null;

    const check = (place: string, where: string, sections: Sections, wanted?: Leaf) => {
      edits += 1;
      const report = (kind: EditProblemKind, detail: string) => problems.push({ kind, place, detail: `${file.name} ${where} ${detail}`.trim() });
      try {
        unedited ??= flatten(file.save(structuredClone(file.sections)));
        const before = unedited;
        const after = flatten(file.save(sections));
        const changed = [...new Set([...before.keys(), ...after.keys()])]
          .filter((key) => !(before.has(key) && after.has(key) && same(before.get(key), after.get(key))));
        const describe = () => changed.slice(0, 4)
          .map((key) => `${tail(key)}: ${JSON.stringify(before.get(key))} -> ${JSON.stringify(after.get(key))}`).join("; ");
        if (changed.length === 0) return report("lost", "");
        if (wanted === undefined) return;
        if (!changed.some((key) => same(after.get(key), wanted))) return report("other value", describe());
        if (changed.length > 1) return report("also changed", describe());
      } catch (error) {
        report("threw", String(error).slice(0, 160));
      }
    };

    for (const [sectionName, section] of Object.entries(file.sections)) {
      section.nodes.forEach((node, nodeIndex) => {
        const choices = new Map(getNodeFields(node.type ?? "").map((field) => [field.name, field.enum]));
        for (const [path, value] of leaves(fieldsOf(node))) {
          const place = `${node.type}.${shapeOf(path)}`;
          const tried = tries.get(place) ?? 0;
          if (tried >= perPlace) continue;

          let next: Leaf;
          if (typeof value === "number") next = value + 1;
          else if (typeof value === "boolean") next = !value;
          else if (typeof value === "string") {
            const others = [...(choices.get(path[0]) ?? []), ...(seen.get(place) ?? [])];
            next = others.find((other) => other !== value && other !== "") ?? `${value}_edited`;
          } else continue;

          tries.set(place, tried + 1);
          const sections = structuredClone(file.sections);
          setAt(fieldsOf(sections[sectionName].nodes[nodeIndex]), path, next);
          check(place, `${sectionName} ${JSON.stringify(value)} => ${JSON.stringify(next)}`, sections, next);
        }
      });

      section.edges.forEach((edge, edgeIndex) => {
        const target = section.nodes.find((node) => node.id === edge.target);
        const place = `${target?.type} <- ${String(edge.targetHandle).replace(/\d+/g, "#")}`;
        const tried = tries.get(place) ?? 0;
        if (tried >= perPlace) return;
        tries.set(place, tried + 1);
        const sections = structuredClone(file.sections);
        sections[sectionName].edges.splice(edgeIndex, 1);
        check(place, `${sectionName} disconnect`, sections);
      });
    }
  }

  return { edits, places: tries.size, problems };
}
