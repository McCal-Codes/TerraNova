import { describe, expect, it } from "vitest";
import {
  compilePositions, createNearestPositions, findNearestPositions, frameworkPositionsOf,
} from "../gamePositions";
import { createEvaluationContext } from "../evalContext";
import { jsonToGraph } from "@/utils/jsonToGraph";
import { graphToJson } from "@/utils/graphToJson";
import { normalizeExport, normalizeImport } from "@/utils/fileTypeDetection";

const X_HEIGHT = Math.sqrt(0.75);

/** The shipped world structures' biome cells: a triangular grid, 430 blocks apart. */
const biomeCells = {
  Type: "Jitter2d",
  Magnitude: 0,
  Seed: "World-Biome-Cells",
  Positions: {
    Type: "Scaler",
    Scale: { X: 430, Y: 430, Z: 430 },
    Positions: { Type: "Offset", Offset: { X: 0, Y: 0, Z: 0.5 }, Positions: { Type: "TriangularGrid2d" } },
  },
};

function collect(spec: unknown, min: number, max: number): string[] {
  const out: string[] = [];
  compilePositions(spec)?.(min, -1, min, max, 1, max, (x, y, z) => out.push(`${x.toFixed(3)},${y},${z}`));
  return out.sort();
}

describe("game position providers", () => {
  it("lays a triangular grid with every other column shifted half a step", () => {
    expect(collect({ Type: "TriangularGrid2d" }, -1, 1)).toEqual([
      `${(-X_HEIGHT).toFixed(3)},0,-1`, `${(-X_HEIGHT).toFixed(3)},0,0`,
      "0.000,0,-0.5", "0.000,0,0.5",
      `${X_HEIGHT.toFixed(3)},0,-1`, `${X_HEIGHT.toFixed(3)},0,0`,
    ].sort());
  });

  it("lays a square grid on whole numbers, upper bound excluded", () => {
    expect(collect({ Type: "SquareGrid2d" }, 0, 2)).toEqual(["0.000,0,0", "0.000,0,1", "1.000,0,0", "1.000,0,1"]);
  });

  it("offsets before it scales, as the nesting says", () => {
    const found = findNearestPositions(compilePositions(biomeCells)!, 10, 0, 20, 460, false, createNearestPositions());
    expect([found.x1, found.y1, found.z1]).toEqual([0, 0, 0]);
    expect(found.d1).toBeCloseTo(Math.hypot(10, 20), 9);
    expect(found.has2).toBe(true);
  });

  it("reports no position out of reach", () => {
    const list = compilePositions({ Type: "List", Positions: [{ X: 100, Y: 0, Z: 0 }] })!;
    expect(findNearestPositions(list, 0, 0, 0, 50, false, createNearestPositions()).has1).toBe(false);
  });

  it("declines layouts it cannot reproduce", () => {
    expect(compilePositions({ ...biomeCells, Magnitude: 70 })).toBeNull();
    expect(compilePositions({ Type: "Framework", Name: "Missing" }, {})).toBeNull();
    expect(compilePositions({ Type: "Clusters" })).toBeNull();
  });

  it("jitters each position inside its disc, the same way every time", () => {
    const jittered = { Type: "Jitter2d", Magnitude: 0.2, Seed: "A", Positions: { Type: "SquareGrid2d" } };
    const list = () => {
      const out: [number, number][] = [];
      compilePositions(jittered, undefined, () => 1234)!(-3, -1, -3, 3, 1, 3, (x, _y, z) => out.push([x, z]));
      return out;
    };
    const first = list();
    expect(first).toEqual(list());
    expect(first.length).toBeGreaterThan(30);
    let moved = 0;
    for (const [x, z] of first) {
      const offset = Math.hypot(x - Math.round(x), z - Math.round(z));
      expect(offset).toBeLessThanOrEqual(0.2);
      if (offset > 0) moved++;
    }
    expect(moved).toBeGreaterThan(30);
  });

  it("reads position lists out of a world structure's Framework", () => {
    const framework = frameworkPositionsOf({
      Framework: [
        { Type: "DecimalConstants", Entries: [{ Name: "Base", Value: 100 }] },
        { Type: "Positions", Entries: [{ Name: "World-Biome-Cells", Positions: biomeCells }] },
      ],
    });
    expect(Object.keys(framework)).toEqual(["World-Biome-Cells"]);
    expect(compilePositions({ Type: "Framework", Name: "World-Biome-Cells" }, framework)).not.toBeNull();
  });
});

describe("PositionsCellNoise on game positions", () => {
  const cellNoise = (returnType: Record<string, unknown>, positions: unknown = biomeCells) => ({
    Type: "PositionsCellNoise",
    MaxDistance: 460,
    ReturnType: returnType,
    DistanceFunction: { Type: "Euclidean" },
    Positions: positions,
  });

  function evaluatorFor(json: Record<string, unknown>, frameworkSource?: unknown) {
    const graph = jsonToGraph(normalizeImport(json) as never, 0, 0, "t");
    const ctx = createEvaluationContext(graph.nodes, graph.edges, undefined, {
      frameworkPositions: frameworkPositionsOf(frameworkSource),
    })!;
    return (x: number, z: number) => ctx.evaluate(ctx.rootId, x, 0, z);
  }

  it("gives a whole cell the value sampled at its position", () => {
    const at = evaluatorFor(cellNoise({ Type: "CellValue", Density: { Type: "XValue" }, DefaultValue: 7 }));
    // Both samples are closest to the cell one column over, at x = 430 * sqrt(0.75).
    expect(at(380, 200)).toBeCloseTo(430 * X_HEIGHT, 9);
    expect(at(360, 30)).toBeCloseTo(430 * X_HEIGHT, 9);
    expect(at(10, 20)).toBe(0);
  });

  it("uses the default value where no cell is in reach", () => {
    const far = { Type: "List", Positions: [{ X: 5000, Y: 0, Z: 0 }] };
    const at = evaluatorFor(cellNoise({ Type: "CellValue", Density: { Type: "XValue" }, DefaultValue: 7 }, far));
    expect(at(0, 0)).toBe(7);
  });

  it("scales distance to -1..1 across the reach", () => {
    const at = evaluatorFor(cellNoise({ Type: "Distance" }));
    expect(at(0, 0)).toBe(-1);
    expect(at(0, 230)).toBeCloseTo((200 / 460) * 2 - 1, 9);
  });

  it("finds cells a Framework entry names", () => {
    const world = { Framework: [{ Type: "Positions", Entries: [{ Name: "Cells", Positions: biomeCells }] }] };
    const at = evaluatorFor(cellNoise({ Type: "Distance" }, { Type: "Framework", Name: "Cells" }), world);
    expect(at(0, 430)).toBe(-1);
  });
});

describe("logic densities", () => {
  const constant = (Value: number) => ({ Type: "Constant", Value });
  function valueOf(json: Record<string, unknown>): number {
    const graph = jsonToGraph(normalizeImport(json) as never, 0, 0, "l");
    const ctx = createEvaluationContext(graph.nodes, graph.edges)!;
    return ctx.evaluate(ctx.rootId, 0, 0, 0);
  }

  it("Selector returns input 0 when input 2 is not zero, else input 1", () => {
    expect(valueOf({ Type: "Selector", Inputs: [constant(5), constant(9), constant(1)] })).toBe(5);
    expect(valueOf({ Type: "Selector", Inputs: [constant(5), constant(9), constant(0)] })).toBe(9);
    expect(valueOf({ Type: "Selector", Inputs: [constant(5), constant(9)] })).toBe(0);
  });

  it("comparisons answer 1 or 0", () => {
    expect(valueOf({ Type: "LessOrEqual", Inputs: [constant(0.62), constant(0.62)] })).toBe(1);
    expect(valueOf({ Type: "LessThan", Inputs: [constant(0.62), constant(0.62)] })).toBe(0);
    expect(valueOf({ Type: "GreaterThan", Inputs: [constant(2), constant(1)] })).toBe(1);
    const and = { Type: "And", Inputs: [constant(2), constant(0)] };
    const or = { Type: "Or", Inputs: [constant(2), constant(0)] };
    expect(valueOf({ Type: "Selector", Inputs: [constant(5), constant(9), and] })).toBe(9);
    expect(valueOf({ Type: "Selector", Inputs: [constant(5), constant(9), or] })).toBe(5);
    expect(valueOf({ Type: "Selector", Inputs: [constant(5), constant(9), { Type: "Not", Inputs: [or] }] })).toBe(9);
    expect(valueOf({ Type: "Xor", Inputs: [constant(2), constant(3)] })).toBe(0);
  });
});

describe("PositionsCellNoise return type round trip", () => {
  const id = (name: string) => `${name}-00000000-0000-0000-0000-000000000000`;
  const strip = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(strip)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value).filter(([key]) => !key.startsWith("$")).map(([key, v]) => [key, strip(v)]),
          )
        : value;

  /** Loads and saves a node, checks nothing else on it changed, and returns its ReturnType. */
  function roundTrip(returnType: Record<string, unknown>): unknown {
    const json = {
      $NodeId: id("PositionsCellNoise.Density"),
      Type: "PositionsCellNoise",
      Skip: false,
      MaxDistance: 460,
      ReturnType: returnType,
      DistanceFunction: { $NodeId: id("Euclidean.DistanceFunction"), Type: "Euclidean" },
      Positions: { $NodeId: id("Framework.Positions"), Type: "Framework", Skip: false, Name: "World-Biome-Cells" },
    };
    const graph = jsonToGraph(normalizeImport(json) as never, 0, 0, "r");
    const back = normalizeExport(graphToJson(graph.nodes, graph.edges) as never) as Record<string, unknown>;
    expect(Object.keys(strip(back) as object).sort()).toEqual(Object.keys(strip(json) as object).sort());
    return strip(back.ReturnType);
  }

  it("keeps the cell value density and default through load and save", () => {
    expect(roundTrip({
      $NodeId: id("CellValue.ReturnType"),
      Type: "CellValue",
      Density: { $NodeId: id("Constant.Density"), Type: "Constant", Skip: false, Value: 0.5 },
      DefaultValue: 3,
    })).toEqual({ Type: "CellValue", Density: { Type: "Constant", Skip: false, Value: 0.5 }, DefaultValue: 3 });
  });

  it("keeps settings of return types it has no fields for", () => {
    const delimiters = [{ From: 0, To: 1, Density: { Type: "Constant", Skip: false, Value: 2 } }];
    expect(roundTrip({ $NodeId: id("Density.ReturnType"), Type: "Density", DefaultValue: 1, Delimiters: delimiters }))
      .toEqual({ Type: "Density", DefaultValue: 1, Delimiters: delimiters });
  });
});
