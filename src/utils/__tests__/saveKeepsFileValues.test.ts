import { beforeEach, describe, expect, it } from "vitest";
import { useEditorStore } from "@/stores/editorStore";
import { extractNoiseRangeFromWorldStructure } from "@/utils/applyWorldStructureImport";
import { normalizeExport, normalizeImport } from "@/utils/fileTypeDetection";
import { graphToJson } from "@/utils/graphToJson";
import { internalToHytale, internalToHytaleBiome } from "@/utils/internalToHytale";
import { jsonToGraph } from "@/utils/jsonToGraph";
import { buildPropEntryFromSection, buildPropSectionGraph, readPropMeta } from "@/utils/propSectionAssets";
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

describe("values other fields stood in for", () => {
  /** Opens one asset, takes it through the graph, and writes it out again. */
  function saved(asset: Record<string, unknown>) {
    const { nodes, edges } = jsonToGraph(normalizeImport({ $NodeId: "a", ...asset }) as never, 0, 0, "a");
    return normalizeExport(graphToJson(nodes, edges) as never) as Record<string, never>;
  }
  const noise = { Type: "SimplexNoise2D", Seed: "A" };

  it("keeps skipped nodes skipped, and the others on", () => {
    const out = saved({ Type: "Sum", Inputs: [{ ...noise, Skip: true }, { Type: "Abs", Inputs: [{ ...noise, Skip: true }] }, noise] });
    const [first, abs, last] = out.Inputs as unknown as { Type: string; Skip: boolean; Inputs: { Skip: boolean }[] }[];
    expect(first.Skip).toBe(true);
    expect([abs.Type, abs.Skip, abs.Inputs[0].Skip]).toEqual(["Abs", false, true]);
    expect(last.Skip).toBe(false);
  });

  it("keeps a skipped material in a queue skipped", () => {
    const block = { Type: "Constant", Material: { Solid: "Rock_Stone" } };
    const field = { Type: "FieldFunction", Skip: true, FieldFunction: noise, Delimiters: [{ From: 0, To: 1000, Material: block }] };
    const biome = normalizeImport({ $NodeId: "Biome-1", Name: "T", MaterialProvider: {
      Type: "Solidity", Solid: { Type: "Queue", Queue: [field, { Type: "SpaceAndDepth", Skip: true, Layers: [] }, block] }, Empty: block,
    } });
    const { nodes, edges } = jsonToGraph(biome.MaterialProvider as never, 0, 0, "m", "MaterialProvider");
    const out = internalToHytaleBiome({ ...biome, MaterialProvider: graphToJson(nodes, edges) });
    const { Queue } = (out.MaterialProvider as { Solid: { Queue: { Type: string; Skip?: boolean }[] } }).Solid;
    expect(Queue.map((entry) => [entry.Type, entry.Skip === true])).toEqual([["FieldFunction", true], ["SpaceAndDepth", true], ["Constant", false]]);
  });

  it.each([
    { Type: "SimplexNoise3D", ScaleXZ: 50, ScaleY: 20 },
    { Type: "CellNoise3D", ScaleX: 10, ScaleY: 20, ScaleZ: 30 },
    { Type: "CellNoise2D", ScaleX: 10, ScaleZ: 30 },
    { Type: "SimplexNoise3D", ScaleXZ: 50, ScaleY: 50 },
  ])("keeps the scales of %o", (scales) => {
    const out = saved({ ...scales, Seed: "A" });
    expect(out).toMatchObject(scales);
    expect(out).not.toHaveProperty("Frequency");
  });

  it("writes a constant vector as a provider or a point, whichever the port takes", () => {
    const out = saved({
      Type: "Angle",
      Vector: { X: 1, Y: 2, Z: 3 },
      VectorProvider: {
        Type: "ScalarMultiplier",
        Vector: { Type: "Constant", Vector: { X: 0, Y: 30, Z: -15 } },
        Scalar: noise,
      },
    });
    expect(out.Vector).toMatchObject({ X: 1, Y: 2, Z: 3 });
    expect(out.Vector).not.toHaveProperty("Type");
    expect((out.VectorProvider as { Vector: unknown }).Vector).toMatchObject({ Type: "Constant", Vector: { X: 0, Y: 30, Z: -15 } });
  });

  // `before` is the name TerraNova wrote until now; those files still have to open.
  describe.each([
    { port: "Vector:DensityGradient", name: "Density", before: "DensityFunction" },
    { port: "Vector:Cache", name: "Vector", before: "VectorProvider" },
    { port: "Vector:Exported", name: "VectorProvider", before: "Input" },
    { port: "Prop:Density", name: "Density", before: "DensityFunction" },
  ])("the input of $port", ({ port, name, before }) => {
    const [category, type] = port.split(":");
    const child = name === "Density" ? noise : { Type: "Constant", Vector: { X: 1, Y: 2, Z: 3 } };

    it.each([name, before])("is connected and saved as the game reads it when stored as %s", (stored) => {
      const node = { Type: type, [stored]: child };
      const { nodes, edges } = jsonToGraph(normalizeImport({
        $NodeId: "Root-00000000-0000-0000-0000-000000000000",
        ...(category === "Prop" ? { Type: "Union", Props: [node] } : { Type: "Angle", VectorProvider: node }),
      }) as Parameters<typeof jsonToGraph>[0]);
      const opened = nodes.find((n) => n.type === port)!;
      expect(edges.filter((edge) => edge.target === opened.id).map((edge) => edge.targetHandle)).toEqual([name]);
      expect(HANDLE_REGISTRY[port].some((handle) => handle.type === "target" && handle.id === name)).toBe(true);

      const root = normalizeExport(graphToJson(nodes, edges)!);
      const out = category === "Prop" ? (root.Props as unknown[])[0] : root.VectorProvider;
      expect(out).toMatchObject({ Type: type, [name]: child });
      expect(out).not.toHaveProperty(before);
    });
  });

  it("reads the first input of a node that has too many, and keeps the rest", () => {
    const inputs = [1, 2, 3].map((Value) => ({ Type: "Constant", Value }));
    const out = saved({ Type: "Inverter", Inputs: inputs });
    expect((out.Inputs as unknown as { Value: number }[]).map((input) => input.Value)).toEqual([1, 2, 3]);
  });

  it("reads the offset the game reads when a position has both forms", () => {
    const positions = { Type: "Offset", Offset: { X: 0, Y: 49, Z: 0 }, OffsetX: 0, OffsetY: 0, OffsetZ: 0, Positions: { Type: "Imported", Name: "A" } };
    const biome = normalizeImport({ $NodeId: "Biome-1", Name: "T", Props: [{ PropDistribution: { Type: "Constant", Positions: positions } }] });
    const { nodes, edges } = buildPropSectionGraph((biome.Props as Record<string, unknown>[])[0], "p");
    const out = internalToHytaleBiome({ ...biome, Props: [buildPropEntryFromSection(nodes, edges, readPropMeta({}))] });
    const saved = (out.Props as { PropDistribution: { Positions: Record<string, unknown> } }[])[0].PropDistribution.Positions;
    expect(saved.OffsetY ?? (saved.Offset as { Y: number }).Y).toBe(49);
  });

  it("keeps the direction and the strength of a vector warp apart", () => {
    const out = saved({ Type: "VectorWarp", WarpFactor: 5, WarpVector: { X: 1, Y: 0, Z: 1 }, Inputs: [noise, { Type: "Constant", Value: 2 }] });
    expect(out.WarpVector).toMatchObject({ X: 1, Y: 0, Z: 1 });
    expect((out.Inputs as unknown as { Type: string }[]).map((input) => input.Type)).toEqual(["SimplexNoise2D", "Constant"]);
  });

  it("keeps the offset of a prop and the block of a floor pattern", () => {
    const stone = { Type: "BlockType", Material: { Solid: "Rock_Stone" } };
    const prop = { PropDistribution: { Type: "Constant", Positions: { Type: "Imported", Name: "A" },
      Pattern: { Type: "Floor", Floor: stone, Pattern: stone },
      Prop: { Type: "Union", Props: [{ Type: "Offset", Offset: { X: 35, Y: 0, Z: 1 }, Prop: { Type: "Imported", Name: "B" } }] } } };
    const biome = normalizeImport({ $NodeId: "Biome-1", Name: "T", Props: [prop] });
    const { nodes, edges } = buildPropSectionGraph((biome.Props as Record<string, unknown>[])[0], "p");
    const out = internalToHytaleBiome({ ...biome, Props: [buildPropEntryFromSection(nodes, edges, readPropMeta({}))] });
    const saved = (out.Props as { PropDistribution: typeof prop.PropDistribution }[])[0].PropDistribution;
    expect(saved.Prop.Props[0].Offset).toMatchObject({ X: 35, Y: 0, Z: 1 });
    expect(saved.Pattern).toMatchObject({ Type: "Floor", Floor: { Type: "BlockType", Material: { Solid: "Rock_Stone" } } });
    expect(saved.Pattern).not.toHaveProperty("Limit");
  });

  it("keeps a tint band that holds another provider", () => {
    const range = { MinInclusive: -1, MaxExclusive: 1 };
    const inner = { Type: "DensityDelimited", Density: noise, Delimiters: [{ Tint: { Type: "Constant", Color: "#123456" }, Range: range }] };
    const biome = normalizeImport({ $NodeId: "Biome-1", Name: "T", TintProvider: { Type: "DensityDelimited", Density: noise, Delimiters: [{ Tint: inner, Range: range }] } });
    const out = internalToHytaleBiome(biome);
    expect((out.TintProvider as { Delimiters: { Tint: unknown }[] }).Delimiters[0].Tint).toMatchObject(inner);
  });

  it("keeps a prop entry's context precision, and adds none", () => {
    const graph = buildPropSectionGraph({ PropDistribution: { Type: "Imported", Name: "A" } }, "p");
    const entry = (prop: Record<string, unknown>) => buildPropEntryFromSection(graph.nodes, graph.edges, readPropMeta(prop));
    expect(entry({ Runtime: 2, ContextPrecision: "Chunk" })).toMatchObject({ Runtime: 2, Skip: false, ContextPrecision: "Chunk" });
    expect(entry({ Runtime: 2 })).not.toHaveProperty("ContextPrecision");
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
