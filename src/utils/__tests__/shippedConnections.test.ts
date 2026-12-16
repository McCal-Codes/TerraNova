import { describe, expect, it } from "vitest";
import type { Edge, Node } from "@xyflow/react";
import { findHandleDef } from "@/nodes/handleRegistry";
import { resolveCompoundHandles } from "@/nodes/shared/resolveCompoundHandles";
import { createEvaluationContext } from "@/utils/densityEvaluator";
import { normalizeExport, normalizeImport } from "@/utils/fileTypeDetection";
import { graphToJson } from "@/utils/graphToJson";
import { jsonToGraph } from "@/utils/jsonToGraph";

type Json = Record<string, unknown>;
type Graph = { nodes: Node[]; edges: Edge[] };

const open = (file: Json): Graph => jsonToGraph(normalizeImport({ $NodeId: "Root-1", ...file }) as never);
const save = ({ nodes, edges }: Graph) =>
  JSON.parse(JSON.stringify(normalizeExport(graphToJson(nodes, edges)!))) as Json;
const ports = ({ nodes, edges }: Graph) =>
  edges.map((edge) => ({
    handle: edge.targetHandle,
    known: !!findHandleDef(nodes.find((n) => n.id === edge.target)!.type!, edge.targetHandle!),
    child: nodes.find((n) => n.id === edge.source)!.type,
  }));
const constant = (Value: number) => ({ Type: "Constant", Value });
const floor = { Type: "Floor", Floor: { Type: "BlockType", Material: { Solid: "Rock_Stone" } } };
const scanner = { Type: "ColumnLinear", MinY: 4, MaxY: 90, ResultCap: 3, TopDownOrder: true, RelativeToPosition: true, BaseHeightName: "Base" };

describe("connections in the game's files", () => {
  it.each<[string, Json, Record<string, string>]>([
    ["LessOrEqual", { Type: "LessOrEqual", Inputs: [constant(1), constant(2)] }, { "Inputs[0]": "Constant", "Inputs[1]": "Constant" }],
    ["Selector", { Type: "Selector", Inputs: [constant(1), constant(2), constant(0)] }, { "Inputs[0]": "Constant", "Inputs[1]": "Constant", "Inputs[2]": "Constant" }],
    ["Trig", { Type: "Trig", Function: "Cos", Inputs: [constant(1)] }, { Input: "Constant" }],
    ["Gradient", { Type: "Gradient", Axis: { X: 0, Y: 1, Z: 0 }, Inputs: [constant(1)] }, { Axis: "Vector:Constant", Input: "Constant" }],
    ["Box", { Type: "Box", Range: { X: 1, Y: 2, Z: 3 }, Material: { Solid: "Rock_Stone" }, Pattern: floor, Scanner: scanner }, { Size: "Vector:Constant", Pattern: "Pattern:Floor", Scanner: "Scanner:ColumnLinear" }],
    ["Column", { Type: "Column", ColumnBlocks: [], Directionality: { Type: "Random", Seed: "B", Pattern: floor }, Scanner: scanner }, { Directionality: "Directionality:Random", Pattern: "Pattern:Floor", Scanner: "Scanner:ColumnLinear" }],
  ])("%s opens on ports it has and as the right kinds", (_name, file, expected) => {
    const found = ports(open(file));
    expect(found.filter((port) => !port.known)).toEqual([]);
    expect(Object.fromEntries(found.map((port) => [port.handle, port.child]))).toMatchObject(expected);
  });

  it("keeps the pattern and seed of a Random directionality through a save", () => {
    const saved = save(open({ Type: "Column", ColumnBlocks: [], Directionality: { Type: "Random", Seed: "B", Pattern: { Type: "And", Patterns: [floor] } } }));
    expect(saved.Directionality).toMatchObject({ Type: "Random", Seed: "B", Pattern: { Type: "And", Patterns: [{ Type: "Floor" }] } });
  });

  it("keeps a column scanner's result limit, order and base height through a save", () => {
    expect(save(open({ Type: "Column", ColumnBlocks: [], Scanner: scanner })).Scanner).toMatchObject(scanner);
  });

  it("gives a new column scanner a result limit that lets it find something", () => {
    const nodes: Node[] = [
      { id: "column", type: "Prop:Column", position: { x: 0, y: 0 }, data: { type: "Column", fields: {} } },
      { id: "scanner", type: "Scanner:ColumnLinear", position: { x: 0, y: 0 }, data: { type: "ColumnLinear", fields: { Range: { Min: 0, Max: 9 } } } },
    ];
    const edges: Edge[] = [{ id: "e", source: "scanner", sourceHandle: "output", target: "column", targetHandle: "Scanner" }];
    expect(save({ nodes, edges }).Scanner).toMatchObject({ MinY: 0, MaxY: 9, ResultCap: 1 });
  });

  it("keeps a cluster's weights and inputs through a save", () => {
    const column = { Type: "Column", ColumnBlocks: [] };
    const cluster = {
      Type: "Cluster", Range: 5, Seed: "A",
      WeightedProps: [{ Weight: 0.7, ColumnProp: column }, { Weight: 0.3, ColumnProp: column }],
      DistanceCurve: { Type: "Constant", Value: 0.5 }, Pattern: floor, Scanner: scanner,
    };
    const graph = open({ $NodeId: "Constant.Assignments-1", Type: "Constant", Prop: cluster });
    expect(ports(graph).map((port) => port.handle)).toEqual(expect.arrayContaining(["Props[0]", "Props[1]", "DistanceCurve", "Pattern", "Scanner"]));
    expect(ports(graph).filter((port) => !port.known)).toEqual([]);
    const saved = save(graph).Prop as Json;
    expect((saved.WeightedProps as Json[]).map((prop) => prop.Weight)).toEqual([0.7, 0.3]);
    expect(saved).toMatchObject({ DistanceCurve: { Type: "Constant", Value: 0.5 }, Pattern: { Type: "Floor" }, Scanner: scanner });
  });

  it("shows and keeps an input the game ignores", () => {
    const graph = open({ Type: "Inverter", Inputs: [constant(1), constant(2)] });
    const root = graph.nodes.find((n) => n.type === "Inverter")!;
    expect(resolveCompoundHandles(root.id, "Inverter", graph.edges).map((handle) => handle.label)).toContain("Unused 2");
    expect((save(graph).Inputs as Json[]).map((input) => input.Value)).toEqual([1, 2]);
    expect(resolveCompoundHandles("other", "Inverter", graph.edges)).toHaveLength(2);
  });

  it("reads the cell noise of a world structure that carries no ids", () => {
    const file = {
      Type: "NoiseRange",
      Density: {
        Type: "PositionsCellNoise", MaxDistance: 50,
        ReturnType: { Type: "CellValue", Density: constant(3), DefaultValue: 0 },
        DistanceFunction: { Type: "Euclidean" },
        Positions: { Type: "List", Positions: [] },
      },
    };
    const opened = normalizeImport(file) as Json;
    expect(ports(jsonToGraph(opened.Density as never, 0, 0, "g", "Density")).filter((port) => !port.known)).toEqual([]);
    expect((JSON.parse(JSON.stringify(normalizeExport(opened))) as typeof file).Density.ReturnType).toMatchObject({ Type: "CellValue", Density: { Type: "Constant", Value: 3 } });
  });

  it("opens an asset without an id as the kind that has its ports", () => {
    const graph = jsonToGraph({ Type: "Constant", Prop: { Type: "Column" } } as never);
    expect(graph.nodes.map((n) => n.type).sort()).toEqual(["Assignment:Constant", "Prop:Column"]);
  });
});

describe("the preview of the new densities", () => {
  const evaluate = (file: Json) => {
    const { nodes, edges } = open(file);
    const root = nodes.find((n) => !edges.some((e) => e.source === n.id))!;
    return createEvaluationContext(nodes, edges, root.id)!.evaluate(root.id, 2, 3, 4);
  };

  it.each<[string, Json, number[], number]>([
    ["Equal within Epsilon", { Type: "Equal", Epsilon: 0.5 }, [1, 1.5], 1],
    ["Equal outside Epsilon", { Type: "Equal", Epsilon: 0.5 }, [1, 1.6], 0],
    ["Equal without Epsilon", { Type: "Equal" }, [1, 1], 1],
    ["Sin by default", { Type: "Trig" }, [1], Math.sin(1)],
    ["Cos after InputScale", { Type: "Trig", Function: "Cos", InputScale: 2 }, [1], Math.cos(2)],
    ["Asin beyond its range", { Type: "Trig", Function: "Asin" }, [5], Math.PI / 2],
  ])("%s", (_name, file, values, expected) => {
    expect(evaluate({ ...file, Inputs: values.map(constant) })).toBeCloseTo(expected, 9);
  });

  it("measures a Gradient against its connected axis", () => {
    const slope = (Axis: Json) => evaluate({ Type: "Gradient", SampleRange: 1, Axis, Inputs: [{ Type: "YValue" }] });
    expect(slope({ X: 0, Y: 1, Z: 0 })).not.toBeCloseTo(slope({ X: 1, Y: 0, Z: 0 }), 3);
  });
});
