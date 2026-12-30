import { describe, expect, it } from "vitest";
import type { Edge, Node } from "@xyflow/react";
import schema from "@/data/hytale-update6-schema.json";
import { nodeTypes } from "@/nodes";
import { findHandleDef, getHandles, HANDLE_REGISTRY } from "@/nodes/handleRegistry";
import { EDITOR_PREFIX_TO_BUNDLE_CATEGORY } from "@/schema/categoryPrefixes";
import { getDefaults } from "@/schema/defaults";
import { SNIPPET_CATALOG } from "@/schema/snippets";
import { WORLDGEN_REFERENCE_BLOCKS } from "@/schema/worldgenReferenceBlocks";
import { normalizeExport, normalizeImport } from "@/utils/fileTypeDetection";
import { graphToJson } from "@/utils/graphToJson";
import { jsonToGraph } from "@/utils/jsonToGraph";

/** Every type in the game's registry, as "Category:Type" → the fields it reads, and whether each is a list. */
const gameFields = new Map<string, Map<string, boolean>>();
(function collect(value: unknown): void {
  if (!value || typeof value !== "object") return;
  for (const [key, entry] of Object.entries(value)) {
    const fields = (entry as { fields?: unknown } | null)?.fields;
    if (key.includes(":") && Array.isArray(fields)) gameFields.set(key, new Map(fields.map((field: { name: string; type: string }) => [field.name, field.type.endsWith("[]")])));
    collect(entry);
  }
})(schema);

const editorPrefix = new Map(Object.entries(EDITOR_PREFIX_TO_BUNDLE_CATEGORY).map(([prefix, category]) => [category as string, prefix]));

/** Ports that only mean something with this field, so they are checked one at a time. */
const neededFields: Record<string, Record<string, Record<string, unknown>>> = {
  PositionsCellNoise: { ReturnCurve: { ReturnType: "Curve" }, ReturnDensity: { ReturnType: "CellValue" } },
};

const cases = Object.keys(HANDLE_REGISTRY).filter((key) => key in nodeTypes).flatMap((key) => {
  const [prefix, type] = key.includes(":") ? key.split(":") : ["Density", key];
  const category = (EDITOR_PREFIX_TO_BUNDLE_CATEGORY as Record<string, string>)[prefix] ?? prefix;
  const fields = gameFields.get(`${category}:${type}`);
  const ports = getHandles(key).filter((handle) => handle.type === "target");
  if (!fields || ports.length === 0) return [];
  const needed = neededFields[key];
  if (!needed) return [{ name: key, key, ports, fields, extra: {} }];
  return Object.entries(needed).map(([only, extra]) =>
    ({ name: `${key} (${only})`, key, fields, extra, ports: ports.filter((port) => port.id === only || !(port.id in needed)) }));
});

describe("the input ports of a node the game has", () => {
  it("are checked for every kind of node", () => expect(cases.length).toBeGreaterThan(90));

  // Every port is connected, since a list closes up around an empty slot.
  it.each(cases)("$name", ({ key, ports, fields, extra }) => {
    const node = (id: string, type: string, data: Record<string, unknown>): Node =>
      ({ id, type, position: { x: 0, y: 0 }, data: { type, fields: data } });
    const nodes = [node("parent", key, { ...getDefaults(key), ...extra })];
    const edges: Edge[] = [];
    ports.forEach((port, index) => {
      const prefix = editorPrefix.get(port.category) ?? port.category;
      nodes.push(node(`child${index}`, port.category === "Density" ? "Imported" : `${prefix}:Imported`, { Name: `MARK${index}.`, Seed: `MARK${index}.` }));
      edges.push({ id: `e${index}`, source: `child${index}`, target: "parent", sourceHandle: "output", targetHandle: port.id });
    });

    const file = JSON.parse(JSON.stringify(normalizeExport(graphToJson(nodes, edges)!))) as Record<string, unknown>;
    const opened = jsonToGraph(normalizeImport(file) as Parameters<typeof jsonToGraph>[0]);
    const result = ports.map((port, index) => {
      const mark = `MARK${index}.`;
      const child = opened.nodes.find((n) => JSON.stringify(n.data).includes(mark));
      return {
        port: port.id,
        readByTheGame: Object.keys(file).filter((field) => JSON.stringify(file[field])?.includes(mark)).map((field) => fields.get(field) === Array.isArray(file[field])),
        reopensAt: opened.edges.find((edge) => edge.source === child?.id)?.targetHandle,
      };
    });
    expect(result).toEqual(ports.map((port) => ({ port: port.id, readByTheGame: [true], reopensAt: port.id })));
  });
});

it("every snippet connects to ports its nodes have", () => {
  for (const snippet of [...SNIPPET_CATALOG, ...WORLDGEN_REFERENCE_BLOCKS]) {
    const type = new Map(snippet.nodes.map((n) => [n.localId, n.type]));
    for (const edge of snippet.edges) {
      expect(findHandleDef(type.get(edge.targetLocal)!, edge.targetHandle!), `${snippet.name}: ${type.get(edge.targetLocal)}.${edge.targetHandle}`).toBeDefined();
    }
  }
});

describe("a name that several kinds of node share", () => {
  const open = (asset: object, field?: string) => jsonToGraph(asset as never, 0, 0, "g", field).nodes.map((n) => n.type);

  it("is the kind its parent's port takes", () => {
    const shared = { Type: "Sum", Inputs: [{ Type: "Constant", Value: 1 }, { Type: "Inverter", Inputs: [{ Type: "Cache", Input: { Type: "BaseHeight" } }] }] };
    expect(open(shared, "Density").sort()).toEqual(["BaseHeight", "Cache", "Constant", "Inverter", "Sum"]);
    const inMaterial = { Type: "FieldFunction", FieldFunction: shared, Materials: [{ Type: "Constant", Material: "Rock_Stone" }] };
    expect(open(inMaterial, "MaterialProvider").sort())
      .toEqual(["BaseHeight", "Cache", "Constant", "Inverter", "Material:Constant", "Material:FieldFunction", "Sum"]);
    const curve = { Type: "Sum", Curves: [{ Type: "Constant", Value: 1 }, { Type: "Inverter", Curve: { Type: "Manual", Points: [] } }] };
    expect(open({ Type: "CurveFunction", Curve: curve }, "Density").sort())
      .toEqual(["Curve:Constant", "Curve:Inverter", "Curve:Manual", "Curve:Sum", "CurveFunction"]);
  });

  it("is the kind its own id says when nothing holds it", () => {
    expect(open({ Type: "Constant", __hytaleNodeId: "Constant.Density-1", Value: 1 })).toEqual(["Constant"]);
    expect(open({ Type: "Constant", __hytaleNodeId: "Constant.Curve-1", Value: 1 })).toEqual(["Curve:Constant"]);
  });
});

// Saved under the editor's own names before; those files still have to open.
it.each([
  ["Curve:Inverter", "Input", "Curve"], ["Curve:Sum", "Inputs[1]", "Curves[0]"], ["Curve:SmoothMin", "Inputs[1]", "CurveB"],
  ["Material:DownwardDepth", "Input", "Material"], ["Material:Striped", "Materials[0]", "Material"],
  ["Pattern:Floor", "SubPattern", "Floor"], ["Pattern:Not", "SubPattern", "Pattern"],
  ["Pattern:Surface", "Floor", "Surface"], ["Pattern:Surface", "Ceiling", "Medium"],
  ["Position:Occurrence", "PositionProvider", "Positions"], ["Position:Union", "Providers[0]", "Positions[0]"],
  ["Prop:Offset", "Input", "Prop"], ["Prop:Mask", "BlockMask", "Mask"], ["Directionality:Pattern", "Pattern", "NorthPattern"],
])("%s opens with its old %s on %s", (key, before, now) => {
  const child = { Type: "Imported", Name: "A" };
  const [, list, index] = /^(.+)\[(\d+)\]$/.exec(before) ?? [];
  const stored = list ? { [list]: Array.from({ length: Number(index) + 1 }, () => child) } : { [before]: child };
  const { nodes, edges } = jsonToGraph({ Type: key, ...stored } as never);
  const handles = edges.filter((edge) => edge.target === nodes[nodes.length - 1].id).map((edge) => edge.targetHandle);
  expect(handles).toContain(now);
  for (const handle of handles) expect(findHandleDef(key, handle!)).toBeDefined();
});

/** Nodes whose inputs the editor holds in another shape than the game's file. */
describe("a node with its own file layout", () => {
  const constant = (Value: number) => ({ Type: "Constant", Value });
  const prop = (Name: string) => ({ Type: "Imported", Name });
  it.each([
    ["MultiMix", { Type: "MultiMix", Inputs: [constant(1), constant(2), constant(3)], Keys: [{ Value: -1, DensityIndex: 0 }, { Value: 1, DensityIndex: 1 }] }, "Density"],
    ["Pipeline", { Type: "Pipeline", Inputs: [constant(1)], Pipeline: [{ Type: "Inverter" }, { Type: "Abs" }] }, "Density"],
    ["TerrainDensity", { Type: "TerrainDensity", Delimiters: [{ From: 0, To: 5, Material: prop("A") }, { From: 5, To: 9, Material: prop("B") }] }, "MaterialProvider"],
    ["DensitySelector", { Type: "Union", Props: [{ Type: "DensitySelector", Density: constant(1), Delimiters: [
      { Range: { MinInclusive: -1, MaxExclusive: 0 }, Prop: prop("A") }, { Range: { MinInclusive: 0, MaxExclusive: 1 }, Prop: prop("B") }] }] }, undefined],
  ])("%s comes back as the file had it", (_name, asset, field) => {
    const { nodes, edges } = jsonToGraph(normalizeImport({ $NodeId: "Root-1", ...asset }) as never, 0, 0, "g", field);
    for (const edge of edges) expect(findHandleDef(nodes.find((n) => n.id === edge.target)!.type!, edge.targetHandle!), edge.targetHandle!).toBeDefined();
    expect(normalizeExport(graphToJson(nodes, edges)!)).toMatchObject(asset);
  });
});
