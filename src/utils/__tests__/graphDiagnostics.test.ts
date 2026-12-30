import { describe, it, expect } from "vitest";
import type { Node, Edge } from "@xyflow/react";
import { analyzeBiome, analyzeGraph, collectInlineImportedRefs, computeFidelityScore, computePreviewFidelityScore } from "../graphDiagnostics";

/* ── Helpers ───────────────────────────────────────────────────────── */

function makeNode(
  id: string,
  type: string,
  fields: Record<string, unknown> = {},
): Node {
  const dataType = type.includes(":") ? type.slice(type.indexOf(":") + 1) : type;
  return {
    id,
    type,
    position: { x: 0, y: 0 },
    data: { type: dataType, fields },
  };
}

function makeEdge(source: string, target: string, targetHandle?: string): Edge {
  return {
    id: `${source}-${target}-${targetHandle ?? ""}`,
    source,
    target,
    targetHandle: targetHandle ?? null,
  };
}

/* ── Tests ─────────────────────────────────────────────────────────── */

describe("analyzeGraph — empty graph", () => {
  it("returns no diagnostics for empty graph", () => {
    expect(analyzeGraph([], [])).toEqual([]);
  });
});

describe("analyzeGraph — Hytale channel compatibility", () => {
  it("reports retired worldgen nodes without treating them as removable legacy nodes", () => {
    const nodes = [
      makeNode("mesh", "Position:Mesh2D"),
      makeNode("offset", "Position:Offset"),
      makeNode("old-offset", "Offset"),
      makeNode("cube", "Cube"),
    ];
    const diagnostics = analyzeGraph(nodes, [], null, "release");

    expect(diagnostics.filter((d) => d.code === "retired-worldgen-node").map((d) => d.nodeId))
      .toEqual(["mesh", "old-offset"]);
    expect(diagnostics.filter((d) => d.code === "legacy-node" || d.code === "prerelease-node"))
      .toEqual([]);
  });

  it("warns about prerelease retirements only for the prerelease channel", () => {
    const nodes = [makeNode("depth", "Material:DownwardDepth")];
    expect(analyzeGraph(nodes, [], null, "release"))
      .not.toContainEqual(expect.objectContaining({ code: "retired-worldgen-node" }));
    expect(analyzeGraph(nodes, [], null, "pre-release"))
      .toContainEqual(expect.objectContaining({ code: "retired-worldgen-node", nodeId: "depth" }));
  });
});

describe("computePreviewFidelityScore", () => {
  it("ignores density nodes not on the preview path", () => {
    const nodes: Node[] = [
      makeNode("noise", "SimplexNoise2D"),
      makeNode("sum", "Sum"),
      makeNode("pipe", "Pipeline"),
      makeNode("mat", "Material:Constant", { Solid: "Rock_Stone" }),
    ];
    (nodes[1]!.data as Record<string, unknown>)._outputNode = true;
    const edges = [makeEdge("noise", "sum", "Inputs")];

    expect(computePreviewFidelityScore(nodes, edges)).toBe(100);
    expect(computeFidelityScore(nodes)).toBeLessThan(100);
  });

  it("includes approximated nodes on the preview path", () => {
    const nodes: Node[] = [
      makeNode("noise", "SimplexNoise2D"),
      makeNode("pipe", "Pipeline"),
      makeNode("sum", "Sum"),
    ];
    (nodes[2]!.data as Record<string, unknown>)._outputNode = true;
    const edges = [
      makeEdge("noise", "pipe"),
      makeEdge("pipe", "sum", "Inputs"),
    ];

    expect(computePreviewFidelityScore(nodes, edges)).toBeLessThan(100);
  });
});

describe("analyzeGraph — disconnected inputs", () => {
  it("warns about disconnected required input", () => {
    const nodes = [makeNode("sum", "Sum")];
    const diagnostics = analyzeGraph(nodes, []);
    const warnings = diagnostics.filter((d) => d.severity === "warning" && d.message.includes("disconnected"));
    expect(warnings.length).toBeGreaterThanOrEqual(1);
  });
});

describe("analyzeGraph — prop Conditional export", () => {
  it("warns that prop Conditional export is lossy", () => {
    const nodes = [makeNode("pc", "Prop:Conditional", { Threshold: 0.5 })];
    const diagnostics = analyzeGraph(nodes, []);
    const lossy = diagnostics.filter((d) => d.code === "prop-conditional-lossy-export");
    expect(lossy).toHaveLength(1);
    expect(lossy[0].severity).toBe("warning");
  });
});

describe("analyzeGraph — preview eval status", () => {
  it("emits info for approximated types on the evaluation path", () => {
    const nodes = [makeNode("sd", "SurfaceDensity")];
    const diagnostics = analyzeGraph(nodes, []);
    const infos = diagnostics.filter((d) => d.severity === "info" && d.message.includes("approximated"));
    expect(infos.length).toBe(1);
  });
});

describe("analyzeGraph — cycle detection", () => {
  it("detects cycles and emits errors", () => {
    const nodes = [
      makeNode("a", "Negate"),
      makeNode("b", "Negate"),
    ];
    const edges = [
      makeEdge("a", "b", "Input"),
      makeEdge("b", "a", "Input"),
    ];
    const diagnostics = analyzeGraph(nodes, edges);
    const errors = diagnostics.filter((d) => d.severity === "error" && d.message.includes("cycle"));
    expect(errors.length).toBe(2);
  });
});

describe("analyzeGraph — parallel edges (no false cycle)", () => {
  it("does not flag cycle when same source feeds multiple inputs on one target", () => {
    // One Noise node wired to both InputA and InputB of a Sum — acyclic
    const nodes = [
      makeNode("noise", "SimplexNoise2D", { Scale: 100, Octaves: 4, Lacunarity: 2, Persistence: 0.5 }),
      makeNode("sum", "Sum"),
    ];
    const edges = [
      makeEdge("noise", "sum", "InputA"),
      makeEdge("noise", "sum", "InputB"),
    ];
    const diagnostics = analyzeGraph(nodes, edges);
    const cycleErrors = diagnostics.filter((d) => d.severity === "error" && d.message.includes("cycle"));
    expect(cycleErrors.length).toBe(0);
  });

  it("does not flag cycle in diamond DAG with shared ancestor", () => {
    // A → B, A → C, B → D, C → D (diamond shape, acyclic)
    const nodes = [
      makeNode("a", "Constant", { Value: 1 }),
      makeNode("b", "Negate"),
      makeNode("c", "Abs"),
      makeNode("d", "Sum"),
    ];
    const edges = [
      makeEdge("a", "b", "Input"),
      makeEdge("a", "c", "Input"),
      makeEdge("b", "d", "Inputs[0]"),
      makeEdge("c", "d", "Inputs[1]"),
    ];
    const diagnostics = analyzeGraph(nodes, edges);
    const cycleErrors = diagnostics.filter((d) => d.severity === "error" && d.message.includes("cycle"));
    expect(cycleErrors.length).toBe(0);
  });
});

describe("analyzeGraph — dead nodes", () => {
  it("warns about unreachable dead nodes", () => {
    // c1 connects to sum (terminal), c2 is disconnected (dead)
    const nodes = [
      makeNode("c1", "Constant"),
      makeNode("c2", "Constant"),
      makeNode("sum", "Sum"),
    ];
    const edges = [
      makeEdge("c1", "sum", "Inputs[0]"),
    ];
    const diagnostics = analyzeGraph(nodes, edges);
    const deadWarnings = diagnostics.filter((d) => d.severity === "warning" && d.message.includes("unreachable"));
    expect(deadWarnings.length).toBe(1);
    expect(deadWarnings[0].nodeId).toBe("c2");
  });

  it("does not warn about frame or comment annotations as dead nodes", () => {
    const nodes = [
      makeNode("c1", "Constant"),
      makeNode("sum", "Sum"),
      {
        id: "frame-1",
        type: "frame",
        position: { x: 0, y: 0 },
        data: { type: "frame", name: "Terrain", width: 400, height: 300 },
      },
      {
        id: "comment-1",
        type: "comment",
        position: { x: 0, y: 0 },
        data: { type: "comment", text: "Note", width: 200, height: 100 },
      },
    ];
    const edges = [makeEdge("c1", "sum", "Inputs[0]")];
    const diagnostics = analyzeGraph(nodes, edges);
    const deadWarnings = diagnostics.filter((d) => d.message.includes("unreachable"));
    expect(deadWarnings.map((d) => d.nodeId)).toEqual([]);
  });
});

describe("analyzeGraph — fully connected graph", () => {
  it("returns no disconnected-input warnings for fully connected graph", () => {
    const nodes = [
      makeNode("a", "Constant", { Value: 3 }),
      makeNode("b", "Constant", { Value: 7 }),
      makeNode("sum", "Sum"),
    ];
    const edges = [
      makeEdge("a", "sum", "Inputs[0]"),
      makeEdge("b", "sum", "Inputs[1]"),
    ];
    const diagnostics = analyzeGraph(nodes, edges);
    const disconnected = diagnostics.filter((d) => d.message.includes("disconnected"));
    expect(disconnected.length).toBe(0);
  });

  it("does not require Curves on density Sum when compound inputs are wired", () => {
    const nodes = [
      makeNode("a", "Constant", { Value: 3 }),
      makeNode("b", "Constant", { Value: 7 }),
      makeNode("sum", "Sum"),
    ];
    const edges = [
      makeEdge("a", "sum", "Inputs[0]"),
      makeEdge("b", "sum", "Inputs[1]"),
    ];
    const diagnostics = analyzeGraph(nodes, edges);
    const curveErrors = diagnostics.filter(
      (d) => d.code === "field-constraint" && d.message.includes("Curves"),
    );
    expect(curveErrors).toHaveLength(0);
  });

  it("does not warn on trailing compound expansion slot when min inputs are connected", () => {
    const nodes = [
      makeNode("a", "Constant", { Value: 1 }),
      makeNode("b", "Constant", { Value: 2 }),
      makeNode("sum", "Sum"),
    ];
    const edges = [
      makeEdge("a", "sum", "Inputs[0]"),
      makeEdge("b", "sum", "Inputs[1]"),
    ];
    const diagnostics = analyzeGraph(nodes, edges);
    const disconnected = diagnostics.filter((d) => d.message.includes("disconnected"));
    expect(disconnected).toHaveLength(0);
  });
});

/* ── Rule 5: Clamp Min > Max ──────────────────────────────────────── */

describe("analyzeGraph — Clamp WallB > WallA", () => {
  it("warns when Clamp WallB exceeds WallA (V2 naming)", () => {
    const nodes = [makeNode("c", "Clamp", { WallA: 0, WallB: 1 })];
    const diagnostics = analyzeGraph(nodes, []);
    const warnings = diagnostics.filter(
      (d) => d.severity === "warning" && d.message.includes("WallB") && d.message.includes("exceeds"),
    );
    expect(warnings.length).toBe(1);
    expect(warnings[0].nodeId).toBe("c");
  });

  it("does not warn when Clamp WallB <= WallA", () => {
    const nodes = [makeNode("c", "Clamp", { WallA: 1, WallB: 0 })];
    const diagnostics = analyzeGraph(nodes, []);
    const warnings = diagnostics.filter(
      (d) => d.severity === "warning" && d.message.includes("exceeds"),
    );
    expect(warnings.length).toBe(0);
  });

  it("warns when SmoothClamp WallB exceeds WallA (V2 naming)", () => {
    const nodes = [makeNode("sc", "SmoothClamp", { WallA: 2, WallB: 5 })];
    const diagnostics = analyzeGraph(nodes, []);
    const warnings = diagnostics.filter(
      (d) => d.severity === "warning" && d.message.includes("WallB") && d.message.includes("exceeds"),
    );
    expect(warnings.length).toBe(1);
    expect(warnings[0].nodeId).toBe("sc");
  });

  it("also handles legacy Min/Max field names", () => {
    const nodes = [makeNode("c", "Clamp", { Min: 1, Max: 0 })];
    const diagnostics = analyzeGraph(nodes, []);
    const warnings = diagnostics.filter(
      (d) => d.severity === "warning" && d.message.includes("exceeds"),
    );
    expect(warnings.length).toBe(1);
  });
});

/* ── Rule 6: Normalizer inverted range ─────────────────────────────── */

describe("analyzeGraph — Normalizer inverted range", () => {
  it("warns when SourceRange Min >= Max", () => {
    const nodes = [makeNode("n", "Normalizer", {
      SourceRange: { Min: 1, Max: 0 },
      TargetRange: { Min: 0, Max: 1 },
    })];
    const diagnostics = analyzeGraph(nodes, []);
    const warnings = diagnostics.filter(
      (d) => d.severity === "warning" && d.message.includes("inverted"),
    );
    expect(warnings.length).toBe(1);
    expect(warnings[0].nodeId).toBe("n");
  });

  it("warns when SourceRange Min equals Max", () => {
    const nodes = [makeNode("n", "Normalizer", {
      SourceRange: { Min: 0.5, Max: 0.5 },
      TargetRange: { Min: 0, Max: 1 },
    })];
    const diagnostics = analyzeGraph(nodes, []);
    const warnings = diagnostics.filter(
      (d) => d.severity === "warning" && d.message.includes("inverted"),
    );
    expect(warnings.length).toBe(1);
  });

  it("does not warn when SourceRange Min < Max", () => {
    const nodes = [makeNode("n", "Normalizer", {
      SourceRange: { Min: -1, Max: 1 },
      TargetRange: { Min: 0, Max: 1 },
    })];
    const diagnostics = analyzeGraph(nodes, []);
    const warnings = diagnostics.filter(
      (d) => d.severity === "warning" && d.message.includes("inverted"),
    );
    expect(warnings.length).toBe(0);
  });
});

/* ── Rule 7: Empty Sum/Product inputs ──────────────────────────────── */

describe("analyzeGraph — Sum/Product no inputs", () => {
  it("warns when Sum has no inputs connected", () => {
    const nodes = [makeNode("s", "Sum")];
    const diagnostics = analyzeGraph(nodes, []);
    const warnings = diagnostics.filter(
      (d) => d.severity === "warning" && d.message.includes("no inputs connected"),
    );
    expect(warnings.length).toBe(1);
    expect(warnings[0].nodeId).toBe("s");
  });

  it("warns when Product has no inputs connected", () => {
    const nodes = [makeNode("p", "Product")];
    const diagnostics = analyzeGraph(nodes, []);
    const warnings = diagnostics.filter(
      (d) => d.severity === "warning" && d.message.includes("no inputs connected"),
    );
    expect(warnings.length).toBe(1);
    expect(warnings[0].nodeId).toBe("p");
  });

  it("does not warn when Sum has inputs connected", () => {
    const nodes = [
      makeNode("c", "Constant", { Value: 1 }),
      makeNode("s", "Sum"),
    ];
    const edges = [makeEdge("c", "s", "InputA")];
    const diagnostics = analyzeGraph(nodes, edges);
    const warnings = diagnostics.filter(
      (d) => d.severity === "warning" && d.message.includes("no inputs connected"),
    );
    expect(warnings.length).toBe(0);
  });
});

/* ── Rule 8: Field constraint violations ───────────────────────────── */

describe("analyzeGraph — field constraint violations", () => {
  it("emits error for negative Scale on SimplexNoise2D", () => {
    const nodes = [makeNode("n", "SimplexNoise2D", { Scale: -1, Octaves: 4, Lacunarity: 2, Persistence: 0.5 })];
    const diagnostics = analyzeGraph(nodes, []);
    const errors = diagnostics.filter(
      (d) => d.severity === "error" && d.message.includes("Scale"),
    );
    expect(errors.length).toBe(1);
  });

  it("emits error for missing required Constant Value", () => {
    const nodes = [makeNode("c", "Constant", {})];
    const diagnostics = analyzeGraph(nodes, []);
    const errors = diagnostics.filter(
      (d) => d.severity === "error" && d.message.includes("Constant"),
    );
    expect(errors.length).toBe(1);
  });

  it("does not emit constraint errors for valid fields", () => {
    const nodes = [makeNode("n", "SimplexNoise2D", { Scale: 100, Octaves: 4, Lacunarity: 2, Persistence: 0.5 })];
    const diagnostics = analyzeGraph(nodes, []);
    const constraintErrors = diagnostics.filter(
      (d) => d.message.includes("SimplexNoise2D."),
    );
    expect(constraintErrors.length).toBe(0);
  });

  it("does not require inline Curve when a Curve port edge is connected", () => {
    const nodes = [
      makeNode("cm", "CurveMapper", {}),
      makeNode("curve", "Curve:Manual", {
        Points: [[-50, 0], [0, 0.5], [50, 1]],
      }),
      makeNode("bh", "BaseHeight", { BaseHeightName: "Base", Distance: true }),
    ];
    const edges = [
      makeEdge("bh", "cm", "Input"),
      makeEdge("curve", "cm", "Curve"),
    ];
    const diagnostics = analyzeGraph(nodes, edges);
    const curveErrors = diagnostics.filter(
      (d) => d.nodeId === "cm" && d.severity === "error" && d.message.includes("Curve"),
    );
    expect(curveErrors.length).toBe(0);
  });

  it("does not warn about disconnected Curve port when inline curve is set", () => {
    const nodes = [
      makeNode("cm", "CurveMapper", {
        Curve: { Type: "Manual", Points: [[0, 0], [100, 1]] },
      }),
      makeNode("yv", "YValue"),
    ];
    const edges = [makeEdge("yv", "cm", "Input")];
    const diagnostics = analyzeGraph(nodes, edges);
    const curveDisconnect = diagnostics.filter(
      (d) => d.nodeId === "cm" && d.message.includes("Curve") && d.message.includes("disconnected"),
    );
    expect(curveDisconnect.length).toBe(0);
  });
});

/* ── Rule 9: Output range mismatch hints ───────────────────────────── */

describe("analyzeGraph - output range mismatch hints", () => {
  it("does NOT hint when noise partially overlaps Clamp range (normal usage)", () => {
    const nodes = [
      makeNode("noise", "SimplexNoise2D", { Scale: 100, Octaves: 4, Lacunarity: 2, Persistence: 0.5 }),
      makeNode("clamp", "Clamp", { Min: 0, Max: 1 }),
    ];
    const edges = [makeEdge("noise", "clamp", "Input")];
    const diagnostics = analyzeGraph(nodes, edges);
    const hints = diagnostics.filter(
      (d) => d.severity === "info" && d.nodeId === "clamp" && d.message.includes("entirely"),
    );
    expect(hints.length).toBe(0);
  });

  it("hints when source is entirely below Clamp Min", () => {
    // Zero outputs [0, 0], Clamp Min=1 → source entirely below clamp range
    const nodes = [
      makeNode("zero", "Zero"),
      makeNode("clamp", "Clamp", { Min: 1, Max: 2 }),
    ];
    const edges = [makeEdge("zero", "clamp", "Input")];
    const diagnostics = analyzeGraph(nodes, edges);
    const hints = diagnostics.filter(
      (d) => d.severity === "info" && d.message.includes("entirely below"),
    );
    expect(hints.length).toBe(1);
  });

  it("hints when source range exceeds Normalizer SourceRange entirely", () => {
    const nodes = [
      makeNode("zero", "Zero"),
      makeNode("norm", "Normalizer", {
        SourceRange: { Min: 1, Max: 2 },
        TargetRange: { Min: 0, Max: 1 },
      }),
    ];
    const edges = [makeEdge("zero", "norm", "Input")];
    const diagnostics = analyzeGraph(nodes, edges);
    const hints = diagnostics.filter(
      (d) => d.severity === "info" && d.message.includes("entirely outside"),
    );
    expect(hints.length).toBe(1);
  });

  it("warns when CurveMapper uses 0-1 curve In with BaseHeight Distance", () => {
    const nodes = [
      makeNode("bh", "BaseHeight", { BaseHeightName: "Base", Distance: true }),
      makeNode("cm", "CurveMapper", {
        Curve: {
          Type: "Manual",
          Points: [
            { In: 0, Out: 0 },
            { In: 1, Out: 1 },
          ],
        },
      }),
      makeNode("curve", "Curve:Manual", {
        Points: [[0, 0], [1, 1]],
      }),
    ];
    const edges = [
      makeEdge("bh", "cm", "Input"),
      makeEdge("curve", "cm", "Curve"),
    ];
    const diagnostics = analyzeGraph(nodes, edges);
    expect(
      diagnostics.some((d) => d.code === "curvemapper-in-range-mismatch"),
    ).toBe(true);
  });
});

describe("analyzeGraph - environment delimiter diagnostics", () => {
  it("emits structured diagnostics for invalid environment delimiter ranges", () => {
    const node: Node = {
      id: "env",
      type: "Environment:DensityDelimited",
      position: { x: 0, y: 0 },
      data: {
        type: "DensityDelimited",
        fields: {
          Delimiters: [
            {
              Range: { MinInclusive: -1, MaxExclusive: 0.6 },
              Environment: { Type: "Constant", Environment: "Env_Zone1_Plains" },
            },
            {
              Range: { MinInclusive: 0.4, MaxExclusive: 0.8 },
              Environment: { Type: "Constant", Environment: "Env_Zone1_Caves" },
            },
            {
              Range: { MinInclusive: 0.9, MaxExclusive: 0.2 },
              Environment: { Type: "Constant", Environment: "Env_Zone1" },
            },
          ],
        },
      },
    };

    const diagnostics = analyzeGraph([node], []);
    expect(diagnostics.some((d) => d.code === "env-delimiter-overlap" && d.field === "Delimiters")).toBe(true);
    expect(diagnostics.some((d) => d.code === "env-delimiter-invalid-range" && d.meta?.delimiterIndex === 2)).toBe(true);
  });

  it("tags missing imported names as import diagnostics", () => {
    const nodes = [makeNode("imp", "Environment:Imported", {})];
    const diagnostics = analyzeGraph(nodes, []);
    expect(diagnostics.some((d) => d.code === "import-missing-name" && d.field === "Name")).toBe(true);
  });

  it("accepts project environment names when provided", () => {
    const node: Node = {
      id: "env",
      type: "Environment:DensityDelimited",
      position: { x: 0, y: 0 },
      data: {
        type: "DensityDelimited",
        fields: {
          Delimiters: [
            {
              Range: { MinInclusive: -1, MaxExclusive: 1 },
              Environment: { Type: "Constant", Environment: "Env_CustomBiome" },
            },
          ],
        },
      },
    };

    const diagnostics = analyzeGraph([node], [], { environment: ["Env_CustomBiome"] });
    expect(diagnostics.some((d) => d.code === "env-delimiter-unknown-environment")).toBe(false);
  });

  it("validates imported tint, material, and prop refs against known project assets", () => {
    const nodes: Node[] = [
      {
        id: "tint",
        type: "Tint:Imported",
        position: { x: 0, y: 0 },
        data: { type: "Imported", fields: { Name: "Tint_Forest" } },
      },
      {
        id: "material",
        type: "Material:Imported",
        position: { x: 0, y: 0 },
        data: { type: "Imported", fields: { Name: "Mat_Stone" } },
      },
      {
        id: "prop",
        type: "Prop:Imported",
        position: { x: 0, y: 0 },
        data: { type: "Imported", fields: { Name: "Prop_OakTree" } },
      },
    ];

    const diagnostics = analyzeGraph(nodes, [], {
      tint: ["Tint_Meadow"],
      material: ["Mat_Stone"],
      prop: ["Prop_PineTree"],
    });

    const tintDiagnostic = diagnostics.find((d) => d.code === "asset-import-unknown-ref" && d.nodeId === "tint");
    expect(tintDiagnostic?.meta?.assetKind).toBe("tint");
    expect(tintDiagnostic?.meta?.importName).toBe("Tint_Forest");
    expect(diagnostics.some((d) => d.code === "asset-import-unknown-ref" && d.nodeId === "material")).toBe(false);
    expect(diagnostics.some((d) => d.code === "asset-import-unknown-ref" && d.nodeId === "prop")).toBe(true);
  });
});

describe("analyzeGraph - assignment and export diagnostics", () => {
  it("collects inline Imported assignment references", () => {
    const refs = collectInlineImportedRefs({
      Delimiters: [
        {
          Min: 0.2,
          Max: 1,
          Assignments: { Type: "Imported", Name: "AutumnForest_Cathedral_Grass" },
        },
      ],
    });
    expect(refs).toHaveLength(1);
    expect(refs[0].name).toBe("AutumnForest_Cathedral_Grass");
  });

  it("flags unknown inline assignment imports", () => {
    const node = makeNode("ff", "Assignment:FieldFunction", {
      Delimiters: [
        {
          Min: 0,
          Max: 1,
          Assignments: { Type: "Imported", Name: "Missing_Assignment" },
        },
      ],
    });
    const diagnostics = analyzeGraph([node], [], {
      assignment: ["AutumnForest_Bones"],
    });
    expect(diagnostics.some((d) => d.code === "assignment-import-unknown-ref")).toBe(true);
  });

  it("detects duplicate ExportAs across nodes", () => {
    const nodes = [
      makeNode("a", "Assignment:Weighted", { ExportAs: "AutumnForest_Flowers" }),
      makeNode("b", "Assignment:Weighted", { ExportAs: "AutumnForest_Flowers" }),
    ];
    const diagnostics = analyzeGraph(nodes, []);
    expect(diagnostics.filter((d) => d.code === "duplicate-export-as")).toHaveLength(2);
  });

  it("warns when Prefab prop has no paths", () => {
    const nodes = [makeNode("p", "Prop:Prefab", { WeightedPrefabPaths: [] })];
    const diagnostics = analyzeGraph(nodes, []);
    expect(diagnostics.some((d) => d.code === "prop-prefab-incomplete")).toBe(true);
  });
});

describe("analyzeBiome - section targets", () => {
  it("targets EnvironmentProvider diagnostics to the environment section", () => {
    const diagnostics = analyzeBiome({
      Name: "test_biome",
      EnvironmentProvider: {
        Type: "Constant",
        Environment: "Env_Not_Real",
      },
    });

    const environmentError = diagnostics.find((d) => d.message.includes("unknown environment"));
    expect(environmentError?.biomeSection).toBe("EnvironmentProvider");
  });

  it("targets TintProvider diagnostics to the tint section", () => {
    const diagnostics = analyzeBiome({
      Name: "test_biome",
      TintProvider: {
        Type: "Constant",
        Color: "#12345",
      },
    });

    const tintError = diagnostics.find((d) => d.message.includes("invalid color value"));
    expect(tintError?.biomeSection).toBe("TintProvider");
  });

  it("targets missing biome name diagnostics to the terrain section", () => {
    const diagnostics = analyzeBiome({
      EnvironmentProvider: {
        Type: "Constant",
        Environment: "Env_Zone1_Plains",
      },
    });

    const nameError = diagnostics.find((d) => d.message.includes("no Name"));
    expect(nameError?.biomeSection).toBe("Terrain");
  });

  it("does not warn when EnvironmentProvider is already Default", () => {
    const diagnostics = analyzeBiome({
      Name: "test_biome",
      EnvironmentProvider: { Type: "Default" },
    });

    expect(diagnostics.some((d) => d.code === "biome-environment-no-constants")).toBe(false);
  });

  it("does not warn when EnvironmentProvider is empty object (server default)", () => {
    const diagnostics = analyzeBiome({
      Name: "test_biome",
      EnvironmentProvider: {},
    });

    expect(diagnostics.some((d) => d.code === "biome-environment-no-constants")).toBe(false);
  });

  it("accepts project environment names for biome env refs", () => {
    const diagnostics = analyzeBiome({
      Name: "test_biome",
      EnvironmentProvider: {
        Type: "Constant",
        Environment: "Env_CustomBiome",
      },
    }, { environment: ["Env_CustomBiome"] });

    expect(diagnostics.some((d) => d.code === "biome-environment-unknown-ref")).toBe(false);
  });

  it("flags missing imported or exported biome environment names distinctly", () => {
    const importedDiagnostics = analyzeBiome({
      Name: "test_biome",
      EnvironmentProvider: {
        Type: "Imported",
        Name: "",
      },
    });
    const exportedDiagnostics = analyzeBiome({
      Name: "test_biome",
      EnvironmentProvider: {
        Type: "Exported",
        Name: "",
      },
    });

    expect(importedDiagnostics.some((d) => d.code === "biome-environment-missing-ref-name")).toBe(true);
    expect(exportedDiagnostics.some((d) => d.code === "biome-environment-missing-ref-name")).toBe(true);
    expect(importedDiagnostics.some((d) => d.code === "biome-environment-no-constants")).toBe(false);
    expect(exportedDiagnostics.some((d) => d.code === "biome-environment-no-constants")).toBe(false);
  });

  it("validates imported tint biome refs against known tint assets", () => {
    const diagnostics = analyzeBiome({
      Name: "test_biome",
      TintProvider: {
        Type: "Imported",
        Name: "Tint_Forest",
      },
    }, { tint: ["Tint_Meadow"] });

    const tintDiagnostic = diagnostics.find((d) => d.code === "biome-tint-unknown-ref");
    expect(tintDiagnostic?.meta?.assetKind).toBe("tint");
    expect(tintDiagnostic?.meta?.importName).toBe("Tint_Forest");
  });
});
