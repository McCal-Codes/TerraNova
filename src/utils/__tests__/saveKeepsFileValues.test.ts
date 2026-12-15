import { beforeEach, describe, expect, it } from "vitest";
import { useEditorStore } from "@/stores/editorStore";
import { extractNoiseRangeFromWorldStructure } from "@/utils/applyWorldStructureImport";
import { normalizeExport, normalizeImport } from "@/utils/fileTypeDetection";
import { graphToJson } from "@/utils/graphToJson";
import { internalToHytale, internalToHytaleBiome } from "@/utils/internalToHytale";
import { jsonToGraph } from "@/utils/jsonToGraph";
import { buildPropEntryFromSection, buildPropSectionGraph } from "@/utils/propSectionAssets";
import { HANDLE_REGISTRY } from "@/nodes/handleRegistry";
import { getDefaults } from "@/schema/defaults";

/** Limits past the -1..1 axis and out of order, as shipped world structures have them. */
const shippedRanges = [
  { Biome: "Oceans", Min: 0.15, Max: 2 },
  { Biome: "Mountains", Min: -2, Max: -0.75 },
  { Biome: "Thin", Min: 0.1, Max: 0.105 },
];

describe("biome ranges", () => {
  beforeEach(() => useEditorStore.getState().setBiomeRanges([]));

  it("are stored exactly as the file has them", () => {
    const { biomeRanges } = extractNoiseRangeFromWorldStructure({ Biomes: shippedRanges });
    useEditorStore.getState().setBiomeRanges(biomeRanges);
    expect(useEditorStore.getState().biomeRanges).toEqual(shippedRanges);
  });

  it("are imported from another world structure unchanged", () => {
    useEditorStore.getState().bulkUpdateBiomeRanges(shippedRanges, "Import");
    expect(useEditorStore.getState().biomeRanges).toEqual(shippedRanges);
  });
});

describe("spawn positions", () => {
  // As in the shipped Zone3_Taiga1 world structure.
  const spawnPositions = {
    Type: "Offset",
    Offset: { X: 0, Y: -2147483648, Z: 0 },
    Positions: {
      Type: "FieldFunction",
      FieldFunction: { Type: "Imported", Name: "Biome-Map" },
      Delimiters: [{ Min: -2, Max: 0 }],
      Positions: { Type: "Imported", Name: "Spawns-Default" },
    },
  };

  it("are saved exactly as the file has them", () => {
    const saved = normalizeExport({
      Type: "NoiseRange",
      DefaultBiome: "Oceans",
      Biomes: shippedRanges,
      Density: { Type: "Constant", Value: 1 },
      SpawnPositions: structuredClone(spawnPositions),
    });
    expect(saved.SpawnPositions).toEqual(spawnPositions);
  });

  it("are not added to a world structure without them", () => {
    expect(normalizeExport({ Type: "NoiseRange", Biomes: [] })).not.toHaveProperty("SpawnPositions");
  });
});

it("a position filter keeps the positions it already has", () => {
  const saved = normalizeExport({
    Type: "Occurrence",
    Positions: { Type: "FieldFunction", Positions: { Type: "Imported", Name: "Spawns-Default" } },
  });
  expect(saved.Positions).toMatchObject({ Positions: { Type: "Imported", Name: "Spawns-Default" } });
});

describe("Cache", () => {
  const id = (name: string) => `${name}-00000000-0000-0000-0000-000000000000`;

  function roundTrip(fields: Record<string, unknown>): Record<string, unknown> {
    const graph = jsonToGraph(normalizeImport({
      $NodeId: id("Cache.Density"),
      Type: "Cache",
      Skip: false,
      ...fields,
      Inputs: [{ $NodeId: id("Constant.Density"), Type: "Constant", Skip: false, Value: 1 }],
    }) as never, 0, 0, "c");
    return normalizeExport(graphToJson(graph.nodes, graph.edges) as never) as Record<string, unknown>;
  }

  it("keeps its capacity and export name through load and save", () => {
    expect(roundTrip({ Capacity: 3, ExportAs: "Volcanic1_Caves_Terrain" }))
      .toMatchObject({ Type: "Cache", Capacity: 3, ExportAs: "Volcanic1_Caves_Terrain" });
  });

  it("does not gain a capacity the file did not have", () => {
    expect(roundTrip({})).not.toHaveProperty("Capacity");
  });

  it("still holds one value when it replaces a retired cache type", () => {
    expect(internalToHytale({ Type: "CacheOnce" })).toMatchObject({ Type: "Cache", Capacity: 1 });
  });
});

it("a prop entry survives a preview output mark on one of its density nodes", () => {
  const distribution = {
    Type: "Union",
    PropDistributions: [{
      Type: "Assigned",
      PropDistribution: {
        Type: "Positions",
        Positions: {
          Type: "FieldFunction",
          FieldFunction: { Type: "SimplexNoise2D", Seed: "A" },
          Delimiters: [{ Min: 0.4, Max: 0.6 }],
        },
      },
    }],
  };
  const { nodes, edges } = buildPropSectionGraph({ PropDistribution: distribution }, "prop");
  const noise = nodes.find((n) => n.type === "SimplexNoise2D");
  expect(noise).toBeDefined();
  noise!.data = { ...noise!.data, _outputNode: true };
  const entry = buildPropEntryFromSection(nodes, edges, { Runtime: 1, Skip: false });
  expect(entry.PropDistribution).toEqual(distribution);
});

describe("material layers", () => {
  const block = (Solid: string) => ({ Type: "Constant", Material: { Solid, Fluid: "", SolidBottomUp: false } });
  const noise = { Type: "SimplexNoise2D", Seed: "A" };
  const layer = (Thickness: number, Material: unknown) => ({ Type: "ConstantThickness", Thickness, Material });
  const spaceAndDepth = (...Layers: unknown[]) => ({
    Type: "SpaceAndDepth", LayerContext: "DEPTH_INTO_CEILING", MaxExpectedDepth: 5, Layers,
  });
  const band = (From: number, To: number, Material: unknown) => ({ From, To, Material });
  const field = (...Delimiters: unknown[]) => ({ Type: "FieldFunction", FieldFunction: noise, Delimiters });
  const solidity = (Solid: unknown, Empty: unknown = block("Empty")) => ({ Type: "Solidity", Solid, Empty });

  /** Drops ids and Skip: false, which an export adds to every node. */
  const plain = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(plain);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value)
      .filter(([key, v]) => !key.startsWith("$") && key !== "__hytaleNodeId" && !(key === "Skip" && v === false))
      .map(([key, v]) => [key, plain(v)]));
  };

  /** Opens a biome with this material, takes it through the graph, and saves it. */
  function saved(material: unknown) {
    const biome = normalizeImport({ $NodeId: "Biome-1", Name: "T", MaterialProvider: material });
    const { nodes, edges } = jsonToGraph(biome.MaterialProvider as never, 0, 0, "m", "MaterialProvider");
    return plain(internalToHytaleBiome({ ...biome, MaterialProvider: graphToJson(nodes, edges) }).MaterialProvider);
  }

  const deep = field(band(0, 0.5, block("Rock_Stone")), band(0.5, 1, block("Soil_Dirt")));

  it.each([
    ["a single layer", spaceAndDepth(layer(3, deep))],
    ["two layers", spaceAndDepth(layer(1, block("Soil_Grass")), layer(2, deep))],
    ["three layers of different kinds", spaceAndDepth(
      layer(1, block("Soil_Grass")),
      { Type: "RangeThickness", RangeMin: 1, RangeMax: 4, Seed: "B", Material: deep },
      layer(9, spaceAndDepth(layer(2, block("Rock_Stone")))),
    )],
    ["a queue with an upper limit", { Type: "Queue", Queue: [field(band(0.2, 0.4, block("Soil_Dirt"))), block("Rock_Stone")] }],
    ["a queue with several ranges", { Type: "Queue", Queue: [deep, block("Rock_Stone")] }],
    ["a queue with entries in between", { Type: "Queue", Queue: [
      field(band(0.2, 1000, block("Soil_Dirt"))), spaceAndDepth(layer(1, block("Soil_Mud"))), block("Rock_Stone"),
    ] }],
    ["a queue with no fallback", { Type: "Queue", Queue: [
      field(band(0.2, 1000, block("Soil_Dirt"))), field(band(0.4, 1000, block("Soil_Mud"))),
    ] }],
    ["a block that carries water", { Type: "Constant", Material: { Solid: "Empty", Fluid: "Water_Source" } }],
  ])("keeps %s", (_name, material) => {
    expect(saved(solidity(material))).toEqual(solidity(material));
  });

  it("still reads a plain threshold chain as Conditional, and writes the same queue", () => {
    const queue = { Type: "Queue", Queue: [field(band(0.2, 1000, block("Soil_Dirt"))), block("Rock_Stone")] };
    const biome = normalizeImport({ $NodeId: "Biome-1", Name: "T", MaterialProvider: solidity(queue) });
    expect((biome.MaterialProvider as { Type: string }).Type).toBe("Conditional");
    expect(saved(solidity(queue))).toEqual(solidity(queue));
  });

  it("keeps where the water starts and ends", () => {
    const water = { Type: "Queue", Queue: [{
      Type: "SimpleHorizontal", TopY: 0, TopBaseHeight: "Water", BottomY: -30, BottomBaseHeight: "Bedrock",
      Material: { Type: "Constant", Material: { Fluid: "Water_Source" } },
    }, block("Empty")] };
    expect(saved(solidity(block("Rock_Stone"), water))).toEqual(solidity(block("Rock_Stone"), water));
  });

  it("does not wrap a root that already has its own Solidity", () => {
    const root = { Type: "Queue", Queue: [solidity(block("Rock_Stone"), block("Soil_Mud"))] };
    expect(saved(root)).toEqual(root);
    expect(HANDLE_REGISTRY["Material:Solidity"].filter((h) => h.type === "target").map((h) => h.id)).toEqual(["Solid", "Empty"]);
  });

  it.each(["Slider", "Scale", "Sqrt"])("writes the input of %s where the game reads it", (Type) => {
    const asset = normalizeImport({ $NodeId: "x", Type, Inputs: [{ $NodeId: "y", ...noise }] });
    const out = normalizeExport(asset);
    expect((out.Inputs as { Type: string }[])[0].Type).toBe("SimplexNoise2D");
    expect(out).not.toHaveProperty("Input");
  });
});

describe("position filters", () => {
  // The $NodeId is what marks a file as the game's format, so it gets converted on open.
  const position = (delimiters: object[]) => ({
    $NodeId: "Filter-00000000-0000-0000-0000-000000000000",
    Type: "Occurrence",
    Positions: {
      Type: "FieldFunction",
      ExportAs: "Clearings",
      FieldFunction: { Type: "Imported", Name: "Biome-Map" },
      Delimiters: delimiters,
      Positions: { Type: "Imported", Name: "Spawns-Default" },
    },
  });
  const saveThroughGraph = (delimiters: object[]) => {
    const opened = normalizeImport(structuredClone(position(delimiters)));
    const { nodes, edges } = jsonToGraph(
      opened.Positions as Parameters<typeof jsonToGraph>[0], 0, 0, "pos", "Positions",
    );
    const saved = normalizeExport({ ...opened, Positions: graphToJson(nodes, edges) });
    return { nodes, edges, filter: saved.Positions as Record<string, unknown> };
  };

  it("keep the top of a range", () => {
    const { filter } = saveThroughGraph([{ Min: 0.4, Max: 0.6 }]);
    expect(filter).toMatchObject({
      Type: "FieldFunction",
      ExportAs: "Clearings",
      FieldFunction: { Type: "Imported", Name: "Biome-Map" },
      Positions: { Type: "Imported", Name: "Spawns-Default" },
    });
    expect(filter.Delimiters).toEqual([{ $NodeId: expect.any(String), Min: 0.4, Max: 0.6 }]);
    expect(filter).not.toHaveProperty("Threshold");
  });

  it("keep every range in order", () => {
    const { filter } = saveThroughGraph([{ Min: 0.5, Max: 1 }, { Min: -1, Max: -0.5 }]);
    expect(filter.Delimiters).toMatchObject([{ Min: 0.5, Max: 1 }, { Min: -1, Max: -0.5 }]);
  });

  it("open as the game's node with both inputs on real ports", () => {
    const { nodes, edges } = saveThroughGraph([{ Min: 0.4, Max: 0.6 }]);
    const filter = nodes.find((n) => n.type === "Position:FieldFunction");
    const ports = HANDLE_REGISTRY["Position:FieldFunction"].map((handle) => handle.id);
    const used = edges.filter((e) => e.target === filter?.id).map((e) => e.targetHandle);
    expect(used).toHaveLength(2);
    for (const port of used) expect(ports).toContain(port);
  });

  it("are converted inside a Positions prop distribution, as most shipped filters are", () => {
    const opened = normalizeImport({
      $NodeId: "Positions.PropDistribution-00000000-0000-0000-0000-000000000000",
      Type: "Union",
      PropDistributions: [{ Type: "Positions", Positions: position([{ Min: 0.4, Max: 0.6 }]).Positions }],
    });
    const saved = internalToHytaleBiome({ Props: [{ PropDistribution: opened }] });
    const [prop] = saved.Props as { PropDistribution: { PropDistributions: { $NodeId: string; Positions: object }[] } }[];
    const [distribution] = prop.PropDistribution.PropDistributions;
    expect(distribution.$NodeId).toContain("PropDistribution");
    expect(distribution.Positions).toMatchObject({
      Type: "FieldFunction",
      Delimiters: [{ Min: 0.4, Max: 0.6 }],
      Positions: { Type: "Imported", Name: "Spawns-Default" },
    });
    expect(distribution.Positions).not.toHaveProperty("PositionProvider");
  });

  it("are converted on both inputs of a Clusters node", () => {
    const filter = position([{ Min: 0.4, Max: 0.6 }]).Positions;
    const saved = normalizeExport(normalizeImport({
      $NodeId: "Occurrence.Positions-00000000-0000-0000-0000-000000000000",
      Type: "Occurrence",
      Positions: { Type: "Clusters", Distributor: filter, Cluster: filter },
    }));
    const expected = { Type: "FieldFunction", Delimiters: [{ Min: 0.4, Max: 0.6 }], Positions: filter.Positions };
    expect(saved.Positions).toMatchObject({ Distributor: expected, Cluster: expected });
  });

  it("still save a lone Threshold from an older graph as one range", () => {
    const saved = normalizeExport({
      Type: "Occurrence",
      Positions: { Type: "FieldFunction", Threshold: 0.3 },
    });
    expect((saved.Positions as Record<string, unknown>).Delimiters).toMatchObject([{ Min: 0.3, Max: 1000 }]);
  });

  it("start with one range and nothing the game does not read", () => {
    expect(getDefaults("Position:FieldFunction")).toEqual({ Delimiters: [{ Min: 0.5, Max: 1000 }] });
  });
});
