import { describe, expect, it } from "vitest";
import type { Node } from "@xyflow/react";
import { compareNodeOptions } from "../compareNodeOptions";
import { nextViewMode } from "../viewModeCycle";

function node(id: string, type: string, data: Record<string, unknown> = {}): Node {
  return { id, type, position: { x: 0, y: 0 }, data: { type, ...data } };
}

describe("compareNodeOptions", () => {
  it("labels a node by its type, without the raw id", () => {
    expect(compareNodeOptions([node("9f3c", "Sum")])).toEqual([{ id: "9f3c", label: "Sum" }]);
  });

  it("numbers nodes that share a label, in graph order", () => {
    const options = compareNodeOptions([node("a", "Constant"), node("b", "Sum"), node("c", "Constant")]);
    expect(options.map((o) => o.label)).toEqual(["Constant #1", "Sum", "Constant #2"]);
  });

  it("puts a node's own label first", () => {
    expect(compareNodeOptions([node("a", "Sum", { label: "Hills" })])[0].label).toBe("Hills (Sum)");
  });

  it("ignores a label that only repeats the type", () => {
    expect(compareNodeOptions([node("a", "Sum", { label: "Sum" })])[0].label).toBe("Sum");
  });

  it("leaves out comments and frames", () => {
    const options = compareNodeOptions([node("a", "comment"), node("b", "frame"), node("c", "Sum")]);
    expect(options.map((o) => o.id)).toEqual(["c"]);
  });
});

describe("nextViewMode", () => {
  it("steps graph, preview, split and back", () => {
    expect(nextViewMode("graph")).toBe("preview");
    expect(nextViewMode("preview")).toBe("split");
    expect(nextViewMode("split")).toBe("graph");
  });

  it("returns to the graph from Compare and JSON", () => {
    expect(nextViewMode("compare")).toBe("graph");
    expect(nextViewMode("json")).toBe("graph");
  });
});
