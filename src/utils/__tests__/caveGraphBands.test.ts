import { describe, expect, it } from "vitest";
import { detectCaveGraphBands } from "@/utils/caveGraphBands";
import { jsonToGraph } from "@/utils/jsonToGraph";

const graphNode = {
  Type: "Graph",
  ContentLayer: "Priority0",
  BackgroundValue: 1,
  GraphGenerator: { ImportName: "Seedling_Woods_Caves", Passes: [] },
};

/** The cave wrapper every shipped cave biome uses (Hytale 0.8.1), here from Kweebec. */
function caveTerrain(points: Array<{ In: number; Out: number }>, baseHeight: Record<string, unknown> = {}) {
  return {
    Type: "Min",
    Inputs: [
      { Type: "Constant", Value: 1 },
      {
        Type: "YSampled",
        SampleDistance: 3,
        Interpolate: true,
        Inputs: [
          {
            Type: "Mix",
            Inputs: [
              { Type: "Constant", Value: 1 },
              graphNode,
              {
                Type: "CurveMapper",
                Curve: { Type: "Manual", Points: points },
                Inputs: [{ Type: "BaseHeight", BaseHeightName: "Base", Distance: true, ...baseHeight }],
              },
            ],
          },
        ],
      },
    ],
  };
}

const kweebecCurve = [
  { In: -90, Out: 0 },
  { In: -80, Out: 1 },
  { In: 20, Out: 1 },
  { In: 30, Out: 0 },
];

function bandsOf(json: unknown, contentFields: Record<string, number> = { Base: 100 }) {
  const { nodes, edges } = jsonToGraph(json as never);
  return detectCaveGraphBands(nodes, edges, contentFields);
}

describe("detectCaveGraphBands", () => {
  it("reads the cave depth band from the curve that limits the cave graph", () => {
    const [band] = bandsOf(caveTerrain(kweebecCurve));
    expect(band).toMatchObject({
      generator: "Seedling_Woods_Caves",
      baseHeightName: "Base",
      minY: 10,
      maxY: 130,
      fullMinY: 20,
      fullMaxY: 120,
    });
  });

  it("follows the base height, and takes curve points in any order", () => {
    const windcarved = [
      { In: -7, Out: 0 },
      { In: -12, Out: 1 },
      { In: -72, Out: 1 },
      { In: -80, Out: 0 },
    ];
    const [band] = bandsOf(caveTerrain(windcarved), { Base: 64 });
    expect(band).toMatchObject({ minY: -16, maxY: 57, fullMinY: -8, fullMaxY: 52 });
  });

  it("reports the graph without a band when the base height is unknown or not a distance", () => {
    expect(bandsOf(caveTerrain(kweebecCurve), {})[0]).toMatchObject({ generator: "Seedling_Woods_Caves", minY: null });
    expect(bandsOf(caveTerrain(kweebecCurve, { Distance: false }))[0]).toMatchObject({ minY: null, maxY: null });
  });

  it("reports a bare Graph node with no band, and nothing for a graph without one", () => {
    expect(bandsOf(graphNode)).toEqual([
      expect.objectContaining({ generator: "Seedling_Woods_Caves", minY: null, maxY: null, fullMinY: null }),
    ]);
    expect(bandsOf({ Type: "Constant", Value: 1 })).toEqual([]);
  });
});
