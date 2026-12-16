import { describe, expect, it } from "vitest";
import { createEvaluationContext } from "@/utils/densityEvaluator";
import { prepareGraphGenerator } from "@/utils/graphGeneratorPrepare";
import { jsonToGraph } from "@/utils/jsonToGraph";

/**
 * A small generator in the shape of the game's cave generators: one point every
 * 16 blocks at the base height, each joined to its nearest neighbour, and a
 * tunnel that is empty within 3 blocks of an edge.
 */
const generator = {
  Passes: [
    {
      Type: "Positions",
      Positions: {
        Type: "BaseHeight",
        BedName: "Base",
        Positions: { Type: "Scaler", Scale: { X: 16, Y: 16, Z: 16 }, Positions: { Type: "SquareGrid2d" } },
      },
    },
    {
      Type: "NodeAction",
      NodeAction: {
        Type: "Selector",
        NodeSelector: { Type: "All" },
        NodeAction: { Type: "ProximityConnector", Range: 20, Cap: 1, Seed: "links", NodeSelector: { Type: "All" } },
      },
    },
    {
      Type: "NodeAction",
      NodeAction: {
        Type: "Selector",
        NodeSelector: { Type: "ConnectionCount", Counts: [1, 2, 3, 4] },
        NodeAction: {
          Type: "Content",
          Content: {
            Type: "Constant",
            Content: {
              ContentTags: ["Tunnel"],
              DensityContent: [
                {
                  Range: 12,
                  ContentLayer: "Priority0",
                  Density: {
                    Type: "CurveMapper",
                    Curve: {
                      Type: "Manual",
                      Points: [
                        { In: 0, Out: -1 },
                        { In: 3, Out: 0 },
                        { In: 6, Out: 1 },
                      ],
                    },
                    Inputs: [{ Type: "DistanceToGraphEdge" }],
                  },
                },
              ],
            },
          },
        },
      },
    },
  ],
};

const graphNode = {
  Type: "Graph",
  ContentLayer: "Priority0",
  BackgroundValue: 1,
  GraphGenerator: { ImportName: "Test_Caves", Passes: [] },
};

function context(options: { generators?: boolean; layer?: string } = {}) {
  const { nodes, edges } = jsonToGraph({ ...graphNode, ContentLayer: options.layer ?? "Priority0" } as never);
  const ctx = createEvaluationContext(nodes, edges, undefined, {
    contentFields: { Base: 100 },
    ...(options.generators === false ? {} : { graphGenerators: { Test_Caves: prepareGraphGenerator(generator) } }),
  });
  expect(ctx).not.toBeNull();
  return (x: number, y: number, z: number) => ctx!.evaluate(ctx!.rootId, x, y, z);
}

/** Samples a slab at the base height, where every graph node sits. */
function slab(at: (x: number, y: number, z: number) => number): number[] {
  const values: number[] = [];
  for (let x = -48; x <= 48; x += 2) for (let z = -48; z <= 48; z += 2) values.push(at(x, 100, z));
  return values;
}

describe("approximate cave graph", () => {
  it("carves tunnels along the links and leaves the rest at the background value", () => {
    const values = slab(context());
    const carved = values.filter((value) => value < 0).length;
    expect(carved).toBeGreaterThan(values.length * 0.05);
    expect(carved).toBeLessThan(values.length * 0.8);
    // On a graph node the distance to its edge is 0, the open end of the curve.
    expect(context()(0, 100, 0)).toBe(-1);
  });

  it("stays at the background value away from the network's height", () => {
    const at = context();
    expect(at(0, 160, 0)).toBe(1);
    expect(at(0, 40, 0)).toBe(1);
  });

  it("gives the same answer every time", () => {
    expect(slab(context())).toEqual(slab(context()));
  });

  it("reads the background value without a generator, or for another content layer", () => {
    expect(slab(context({ generators: false })).every((value) => value === 1)).toBe(true);
    expect(slab(context({ layer: "Priority1" })).every((value) => value === 1)).toBe(true);
  });
});
