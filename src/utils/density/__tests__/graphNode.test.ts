import { describe, expect, it } from "vitest";
import { EvalStatus } from "@/schema/types";
import { createEvaluationContext, getEvalStatus } from "@/utils/densityEvaluator";
import { jsonToGraph } from "@/utils/jsonToGraph";

/**
 * Shape taken from the game's own Kweebec biome (Hytale 0.8.1): solid terrain
 * limited by a Graph node that carves the cave network.
 */
const terrainLimitedByCaveGraph = {
  Type: "Min",
  Inputs: [
    { Type: "Constant", Value: 0.5 },
    {
      Type: "Graph",
      ContentLayer: "Priority0",
      BackgroundValue: 1,
      TransitionSlope: 2.5,
      GraphGenerator: { ImportName: "Seedling_Woods_Caves", Passes: [] },
    },
  ],
};

describe("Graph density node", () => {
  it("reads its background value, so terrain under a cave graph stays solid", () => {
    const { nodes, edges } = jsonToGraph(terrainLimitedByCaveGraph as never);
    const ctx = createEvaluationContext(nodes, edges)!;
    expect(ctx.evaluate(ctx.rootId, 0, 64, 0)).toBe(0.5);
  });

  it("reads 0, not NaN, when the background value is not a number", () => {
    const { nodes, edges } = jsonToGraph({ Type: "Graph", BackgroundValue: "high" } as never);
    const ctx = createEvaluationContext(nodes, edges)!;
    expect(ctx.evaluate(ctx.rootId, 0, 64, 0)).toBe(0);
  });

  it("is marked as an approximation, because the graph's caves are not carved", () => {
    expect(getEvalStatus("Graph")).toBe(EvalStatus.Approximated);
  });
});
