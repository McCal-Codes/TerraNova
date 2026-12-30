import { describe, expect, it } from "vitest";
import { writePropColumnBlocks } from "../columnPropHelpers";
import { normalizeExport, normalizeImport } from "../fileTypeDetection";
import { graphToJson } from "../graphToJson";
import { hytaleToInternalBiome } from "../hytaleToInternal";
import { internalToHytaleBiome } from "../internalToHytale";
import { jsonToGraph } from "../jsonToGraph";

type Json = Record<string, unknown>;

/** Open a file as the editor does, then save it without touching anything. */
function reopen(file: Json) {
  const { nodes, edges } = jsonToGraph(normalizeImport(structuredClone(file)) as never);
  return normalizeExport(graphToJson(nodes, edges) as never) as Json;
}

const FLIPPED = { Solid: "Plant_Vine", SolidBottomUp: true };
const WET = { Solid: "Plant_Reeds_Arid", Fluid: "Water_Source" };
const ROTATED = { Solid: "Plant_Vine", SolidRotation: { Yaw: "Ninety", Pitch: "None", Roll: "None" } };

describe("values in the game's files survive opening and saving", () => {
  it.each([["a fluid", WET], ["an upside-down block", FLIPPED], ["a rotated block", ROTATED]])("%s", (_name, Material) => {
    const column = reopen({ $NodeId: "Column.Prop-1", Type: "Column", ColumnBlocks: [{ Y: 2, Material }] });
    expect(column.ColumnBlocks).toMatchObject([{ Y: 2, Material }]);

    const box = reopen({ $NodeId: "Box.Prop-1", Type: "Box", Range: { X: 1, Y: 1, Z: 1 }, Material });
    expect(box.Material).toMatchObject(Material);

    const set = reopen({ $NodeId: "BlockSet.Pattern-1", Type: "BlockSet", BlockSet: { Inclusive: true, Materials: [{ Solid: "Empty" }, Material] } });
    expect((set.BlockSet as Json).Materials).toMatchObject([{ Solid: "Empty" }, Material]);

    const constant = reopen({ $NodeId: "ConstantMaterialProvider-1", Type: "Constant", Material });
    expect(constant.Material).toMatchObject(Material);
  });

  it("a plain column block still opens as a height and a block name", () => {
    const opened = normalizeImport({ $NodeId: "Column.Prop-1", Type: "Column", ColumnBlocks: [{ Y: 0, Material: { Solid: "Wood_Sticks", SolidBottomUp: false } }] });
    expect(opened).toMatchObject({ Height: 0, Material: "Wood_Sticks" });
  });

  it("editing the only block of a column keeps its fluid", () => {
    expect(writePropColumnBlocks({ Type: "Column" }, [{ Y: 3, Material: WET }])).toMatchObject({ ColumnBlocks: [{ Y: 3, Material: WET }] });
    expect(writePropColumnBlocks({ Type: "Column" }, [{ Y: 3, Material: { Solid: "Wood_Sticks" } }])).toMatchObject({ Height: 3, Material: "Wood_Sticks" });
  });

  it("a mesh keeps its height, seed and scales", () => {
    const mesh = { Type: "Mesh", Jitter: 0.2, ScaleX: 12, ScaleY: 12, ScaleZ: 30, Seed: "Flowers_2" };
    const saved = reopen({ $NodeId: "Mesh2D.Positions-1", Type: "Mesh2D", PointsY: 125, PointGenerator: mesh });
    expect(saved).toMatchObject({ PointsY: 125, PointGenerator: mesh });
    for (const key of ["Seed", "ScaleY", "ScaleZ", "Resolution", "Jitter"]) expect(saved).not.toHaveProperty(key);
  });

  it("a mesh that leaves its settings out gets the game's defaults", () => {
    const saved = reopen({ $NodeId: "Mesh2D.Positions-1", Type: "Mesh2D", PointGenerator: { Type: "Mesh" } });
    expect(saved.PointGenerator).toMatchObject({ Jitter: 0.35, ScaleX: 40, ScaleY: 40, ScaleZ: 40, Seed: "A" });
  });

  it("nodes that share an ID stay separate", () => {
    const prefab = (Path: string) => ({ $NodeId: "Prefab.Prop", Type: "Prefab", WeightedPrefabPaths: [{ Path, Weight: 1 }] });
    const saved = reopen({ $NodeId: "Union.Prop", Type: "Union", Props: [prefab("Trees/Gum/"), prefab("Trees/Oak/")] });
    expect(saved.Props).toMatchObject([
      { WeightedPrefabPaths: [{ Path: "Trees/Gum/" }] },
      { WeightedPrefabPaths: [{ Path: "Trees/Oak/" }] },
    ]);
  });

  it("a graph pass keeps its points", () => {
    const file = {
      $NodeId: "Positions.GraphPass-1", Type: "Positions",
      Positions: { $NodeId: "OffsetPositions-1", Type: "Offset", Offset: { X: 0, Y: 60, Z: 0 }, Positions: { $NodeId: "SquareGrid2d.Positions-1", Type: "SquareGrid2d" } },
    };
    const saved = reopen(file);
    expect(saved.$NodeId).toContain("Positions.GraphPass-");
    expect(saved.Positions).toMatchObject({ Type: "Offset", Offset: { X: 0, Y: 60, Z: 0 } });
    expect((saved.Positions as Json).Offset).not.toHaveProperty("Type");
  });

  it.each([["None", "NONE"], ["Down", "DOWN"], ["Sideways", "NONE"]])("a molding direction of %s is saved as %s", (MoldingDirection, expected) => {
    const saved = reopen({ $NodeId: "Prefab.Prop-1", Type: "Prefab", WeightedPrefabPaths: [{ Path: "Trees/", Weight: 1 }], MoldingDirection });
    expect(saved.MoldingDirection).toBe(expected);
  });

  it("a prefab gets no settings the game does not read", () => {
    const file = { $NodeId: "Prefab.Prop-1", Type: "Prefab", WeightedPrefabPaths: [{ Path: "Trees/", Weight: 1 }] };
    const saved = reopen(file);
    for (const unused of ["LegacyPath", "LoadEntities", "MoldingDirection", "MoldingChildren"]) expect(saved).not.toHaveProperty(unused);

    const kept = reopen({ ...file, LoadEntities: false, MoldingChildren: true });
    expect(kept).toMatchObject({ LoadEntities: false, MoldingChildren: true });
  });

  it("a SelfMix keeps its two densities and its curve under the game's names", () => {
    const RatioCurve = { $NodeId: "Manual.Curve-1", Type: "Manual", TailMode: "Constant", Points: [{ In: 0, Out: 0 }, { In: 1, Out: 1 }] };
    const saved = reopen({
      $NodeId: "SelfMix.Density-1",
      Type: "SelfMix",
      Skip: false,
      Other: { $NodeId: "Constant.Density-1", Type: "Constant", Skip: false, Value: 1 },
      Gauge: { $NodeId: "Constant.Density-2", Type: "Constant", Skip: false, Value: 2 },
      RatioCurve,
    });
    expect(String(saved.$NodeId)).toMatch(/^SelfMix\.Density-/);
    expect(saved).not.toHaveProperty("Inputs");
    expect(saved.Other).toMatchObject({ Type: "Constant", Value: 1 });
    expect(saved.Gauge).toMatchObject({ Type: "Constant", Value: 2 });
    expect(saved.RatioCurve).toMatchObject({ Type: "Manual", TailMode: "Constant", Points: RatioCurve.Points });
    expect(saved.RatioCurve).not.toHaveProperty("Skip");
  });

  describe("hand-written files, which have no $NodeId", () => {
    it("a Cache density keeps its Inputs list", () => {
      const saved = reopen({ Type: "Cache", Capacity: 3, Inputs: [{ Type: "Constant", Value: 1 }] });
      expect(String(saved.$NodeId)).toMatch(/^Cache\.Density-/);
      expect(saved.Inputs).toMatchObject([{ Type: "Constant", Value: 1 }]);
      expect(saved).not.toHaveProperty("Input");
    });

    it("a Floor pattern keeps its Floor", () => {
      const Floor = { Type: "BlockType", Material: { Solid: "Soil_Grass" } };
      const saved = reopen({ Type: "Floor", Origin: { Type: "BlockSet", BlockSet: { Inclusive: true, Materials: [{ Solid: "Empty" }] } }, Floor });
      expect(saved.Floor).toMatchObject(Floor);
      expect(saved).not.toHaveProperty("Limit");
    });

    it("a Box prop keeps the BoxBlockType the file came with", () => {
      const saved = reopen({ Type: "Constant", Prop: { Type: "Box", BoxBlockType: "BoxBlockType", Material: { Solid: "Soil_Dirt" } } });
      expect(saved.Prop).toMatchObject({ Type: "Box", BoxBlockType: "BoxBlockType" });
    });

    it("a Mesh2D keeps its point generator's scale and seed", () => {
      const PointGenerator = { Type: "Mesh", ScaleX: 15, ScaleY: 15, ScaleZ: 15, Seed: "Ground" };
      const Positions = { Type: "Mesh2D", PointsY: 98, PointGenerator };
      const saved = reopen({ Type: "Assigned", PropDistribution: { Type: "Positions", Positions }, Assignments: { Type: "Constant", Prop: { Type: "Cuboid" } } });
      expect(saved.PropDistribution).toMatchObject({ Positions });
    });
  });

  describe("a biome's material provider", () => {
    const resave = (MaterialProvider: Json) =>
      internalToHytaleBiome(hytaleToInternalBiome({ $NodeId: "Biome-1", Name: "B", MaterialProvider }).wrapper).MaterialProvider as Json;
    const stone = { $NodeId: "ConstantMaterialProvider-1", Type: "Constant", Material: { Solid: "Rock_Stone" } };

    it("keeps the ExportAs of its Solidity", () => {
      const saved = resave({ $NodeId: "SolidityMaterialProvider-1", Type: "Solidity", ExportAs: "Shared_Materials", Solid: stone, Empty: { ...stone, Material: { Solid: "Empty" } } });
      expect(saved).toMatchObject({ Type: "Solidity", ExportAs: "Shared_Materials", Solid: { Type: "Constant" } });
    });

    it("keeps an older SpaceAndDepth with Depth and Space as written", () => {
      const Depth = { Type: "Queue", Queue: [{ Type: "Constant", Material: { Solid: "Rock_Crystal" } }] };
      const saved = resave({ Type: "Solidity", Solid: { Type: "SpaceAndDepth", Depth, Space: stone }, Empty: stone }).Solid as Json;
      expect(saved).toMatchObject({ Type: "SpaceAndDepth", Depth, Space: { Type: "Constant", Material: { Solid: "Rock_Stone" } } });
      expect(saved).not.toHaveProperty("Layers");
    });

    it.each([["an Imported", { $NodeId: "ImportedMaterialProvider-1", Type: "Imported", Name: "Shared_Materials" }], ["a Constant", stone]])(
      "stays %s when the file has no Solidity around it",
      (_name, provider) => expect(resave(provider).Type).toBe(provider.Type),
    );
  });

  it.each([
    ["Constant.Assignments", { Type: "Constant", ExportAs: "Trees", Prop: { Type: "Union", Props: [] } }],
    ["Weighted.Assignments", { Type: "Weighted", WeightedAssignments: [] }],
    ["List.Positions", { Type: "List", Positions: [] }],
    ["Prefab.Prop", { Type: "Prefab", WeightedPrefabPaths: [{ Path: "Trees/", Weight: 1 }] }],
    ["Cuboid.Prop", { Type: "Cuboid" }],
    ["Constant.PropDistribution", { Type: "Constant" }],
  ])("a file holding a %s is saved as one", (kind, file) => {
    const saved = reopen({ $NodeId: `${kind}-1`, ...file });
    expect(String(saved.$NodeId)).toMatch(new RegExp(kind.endsWith("Positions") ? "Positions-" : `^${kind}-`));
    expect(saved.Type).toBe(file.Type);
    expect(reopen(saved)).toMatchObject({ Type: file.Type });
  });

  it("nodes inside a vector, tint, scanner or distance curve port are saved as their own kind", () => {
    const ids = (saved: Json, ...keys: string[]) => keys.map((key) => String(([saved[key]].flat()[0] as Json).$NodeId).split("-")[0]);
    expect(ids(reopen({ $NodeId: "Mix.TintProvider-1", Type: "Mix", TintA: { Type: "Constant", Color: "#112233" }, TintB: { Type: "Constant", Color: "#445566" } }), "TintA", "TintB"))
      .toEqual(["Constant.TintProvider", "Constant.TintProvider"]);
    expect(ids(reopen({ $NodeId: "Queue.Scanner-1", Type: "Queue", Scanners: [{ Type: "Direct" }] }), "Scanners")).toEqual(["Direct.Scanner"]);
    expect(ids(reopen({ $NodeId: "Cluster.Prop-1", Type: "Cluster", DistanceCurve: { Type: "Manual", Points: [{ In: 0, Out: 1 }] }, WeightedProps: [] }), "DistanceCurve")).toEqual(["ManualCurve"]);
    expect(ids(reopen({ $NodeId: "Angle.Density-1", Type: "Angle", VectorProvider: { Type: "Cache", VectorProvider: { Type: "Constant", Vector: { X: 0, Y: 1, Z: 0 } } } }), "VectorProvider")).toEqual(["Cache.VectorProvider"]);
  });
});
