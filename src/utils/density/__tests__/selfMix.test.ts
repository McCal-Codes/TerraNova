import { describe, expect, it } from "vitest";
import type { Node, Edge } from "@xyflow/react";
import { createEvaluationContext } from "@/utils/density/evalContext";

function node(id: string, type: string, fields: Record<string, unknown> = {}): Node {
  return { id, position: { x: 0, y: 0 }, data: { type, fields } } as Node;
}
function edge(source: string, target: string, handle: string): Edge {
  return { id: `${source}->${target}:${handle}`, source, target, targetHandle: handle } as Edge;
}

const OTHER = 10;

/** Other is 10. The curve doubles the gauge, so the ratio is twice the gauge. */
function selfMix(gauge: number): number {
  const nodes = [
    node("mix", "SelfMix"),
    node("other", "Constant", { Value: OTHER }),
    node("gauge", "Constant", { Value: gauge }),
    node("curve", "Curve:Manual", { Points: [{ x: -1, y: -2 }, { x: 2, y: 4 }] }),
  ];
  const edges = [edge("other", "mix", "Other"), edge("gauge", "mix", "Gauge"), edge("curve", "mix", "RatioCurve")];
  const ctx = createEvaluationContext(nodes, edges, "mix", {});
  if (!ctx) throw new Error("no context");
  return ctx.evaluate(ctx.rootId, 0, 0, 0);
}

describe("SelfMix (Hytale 0.9)", () => {
  it("returns Other when the ratio is 0 or less", () => {
    expect(selfMix(0)).toBe(OTHER);
    expect(selfMix(-0.5)).toBe(OTHER);
  });

  it("returns Gauge when the ratio is 1 or more", () => {
    expect(selfMix(0.5)).toBe(0.5);
    expect(selfMix(1.5)).toBe(1.5);
  });

  it("blends Other and Gauge by the ratio in between", () => {
    // other * (1 - ratio) + gauge * ratio, with gauge 0.25 and ratio 0.5
    expect(selfMix(0.25)).toBeCloseTo(OTHER * 0.5 + 0.25 * 0.5);
  });
});
