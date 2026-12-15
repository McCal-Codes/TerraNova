import { beforeEach, describe, expect, it } from "vitest";
import { useEditorStore } from "@/stores/editorStore";
import { extractNoiseRangeFromWorldStructure } from "@/utils/applyWorldStructureImport";
import { normalizeExport, normalizeImport } from "@/utils/fileTypeDetection";
import { graphToJson } from "@/utils/graphToJson";
import { internalToHytale } from "@/utils/internalToHytale";
import { jsonToGraph } from "@/utils/jsonToGraph";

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
