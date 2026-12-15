import { describe, expect, it } from "vitest";
import type { Edge, Node } from "@xyflow/react";
import { createEvaluationContext } from "../evalContext";
import { evaluatePositions } from "../../positionEvaluator";

const constant = (id: string, Value: number, Skip = false): Node =>
  ({ id, type: "Constant", position: { x: 0, y: 0 }, data: { type: "Constant", fields: { Value, Skip } } });

/** Value of one node whose inputs are constants; a string marks a skipped one. */
function valueOf(type: string, values: (number | string)[], handles = values.map((_, i) => `Inputs[${i}]`), fields = {}) {
  const inputs = values.map((value, i) => constant(`c${i}`, Number(value), typeof value === "string"));
  const root: Node = { id: "root", type, position: { x: 0, y: 0 }, data: { type, fields } };
  const edges: Edge[] = inputs.map((input, i) => ({ id: input.id, source: input.id, target: "root", targetHandle: handles[i] }));
  return createEvaluationContext([root, ...inputs], edges, "root")!.evaluate("root", 0, 0, 0);
}

describe("skipped nodes in the preview", () => {
  it.each([
    ["Multiplier", [3, "9", 2], 6],
    ["Sum", [3, "9", 2], 5],
    ["Min", ["-9", 3, 2], 2],
    ["Max", [-3, "9", -2], -2],
    ["Multiplier", ["3", "2"], 0],
    ["And", [1, "0", 1], 1],
    ["Selector", [1, 2, "1"], 0],
  ] as const)("%s leaves skipped inputs out", (type, values, expected) => {
    expect(valueOf(type, [...values])).toBe(expected);
  });

  it("reads a skipped input as 0 everywhere else", () => {
    expect(valueOf("Inverter", ["5"], ["Input"])).toBeCloseTo(0);
    expect(valueOf("Mix", [4, 6, "1"], ["InputA", "InputB", "Factor"])).toBe(0);
    expect(valueOf("Mix", [4, 6, 0.5], ["InputA", "InputB", "Factor"])).toBe(5);
  });

  it("is 0 when the node itself is skipped", () => {
    expect(valueOf("Sum", [3, 2], undefined, { Skip: true })).toBe(0);
  });

  it("places nothing from a skipped position node", () => {
    const list = (Skip: boolean): Node => ({
      id: "p", type: "Position:List", position: { x: 0, y: 0 },
      data: { type: "List", fields: { Positions: [{ x: 1, y: 0, z: 1 }], Skip } },
    });
    const range = { minX: -8, maxX: 8, minZ: -8, maxZ: 8 };
    expect(evaluatePositions([list(false)], [], range, 1, "p").length).toBe(1);
    expect(evaluatePositions([list(true)], [], range, 1, "p")).toEqual([]);
  });
});
