import { describe, expect, it } from "vitest";
import type { Edge, Node } from "@xyflow/react";
import { findCompatibleHandleForPendingConnection } from "@/components/editor/QuickAddDialog";
import { findHandleDef } from "@/nodes/handleRegistry";
import { acceptsNodeType } from "@/nodes/shared/handles";
import { normalizeExport, normalizeImport } from "@/utils/fileTypeDetection";
import { analyzeGraph } from "@/utils/graphDiagnostics";
import { graphToJson } from "@/utils/graphToJson";
import { jsonToGraph } from "@/utils/jsonToGraph";
import { evaluatePositions } from "@/utils/positionEvaluator";

const node = (id: string, type: string, fields: Record<string, unknown> = {}): Node =>
  ({ id, type, position: { x: 0, y: 0 }, data: { type: type.split(":")[1], fields } });
const edge = (source: string, target: string, targetHandle: string): Edge =>
  ({ id: `${source}-${target}`, source, sourceHandle: "output", target, targetHandle });

describe.each([
  ["Pattern", "Pattern", "Patterns"],
  ["Prop", "Prop", "Props"],
  ["Position", "Positions", "Positions"],
])("%s:Offset", (kind, childField, listField) => {
  const typed = { x: 1, y: 2, z: 3 };
  const nodes = [node("union", `${kind}:Union`), node("offset", `${kind}:Offset`, { Offset: typed }), node("child", `${kind}:Imported`, { Name: "A" })];
  const edges = [edge("offset", "union", `${listField}[0]`), edge("child", "offset", childField)];
  const vector = node("vector", "Vector:Constant", { Value: { x: 4, y: 5, z: 6 } });
  const save = (n: Node[], e: Edge[]) =>
    (normalizeExport(graphToJson(n, e)!) as unknown as Record<string, Record<string, unknown>[]>)[listField][0];

  it("saves a typed offset as the point the game reads", () => {
    expect(save(nodes, edges).Offset).toEqual({ $NodeId: expect.any(String), X: 1, Y: 2, Z: 3 });
  });

  it("saves a connected vector in place of the typed offset", () => {
    expect(save([...nodes, vector], [...edges, edge("vector", "offset", "Offset")]).Offset).toEqual({ $NodeId: expect.any(String), X: 4, Y: 5, Z: 6 });
  });

  it("opens the game's offset on a port the node has", () => {
    const file = { $NodeId: "Union-1", Type: "Union", [listField]: [{ Type: "Offset", Offset: { X: 0, Y: -2, Z: 0 }, [childField]: { Type: "Imported", Name: "A" } }] };
    const opened = jsonToGraph(normalizeImport(file) as never);
    const offset = opened.edges.find((e) => e.targetHandle === "Offset")!;
    expect(opened.nodes.find((n) => n.id === offset.source)).toMatchObject({ type: "Vector:Constant", data: { fields: { Value: { x: 0, y: -2, z: 0 } } } });
    expect(findHandleDef(opened.nodes.find((n) => n.id === offset.target)!.type!, "Offset")).toBeDefined();
  });

  it("has no errors, whether the offset is typed or connected", () => {
    const errors = (n: Node[], e: Edge[]) => analyzeGraph(n, e).filter((d) => d.severity === "error" && ["offset", "vector"].includes(d.nodeId!)).map((d) => d.message);
    expect(errors(nodes, edges)).toEqual([]);
    const untyped = nodes.map((n) => (n.id === "offset" ? node("offset", `${kind}:Offset`) : n));
    expect(errors([...untyped, vector], [...edges, edge("vector", "offset", "Offset")])).toEqual([]);
  });

  it("takes a constant vector only, since the game reads a plain point", () => {
    const port = findHandleDef(`${kind}:Offset`, "Offset")!;
    expect(acceptsNodeType(port, "Vector:Constant")).toBe(true);
    expect(acceptsNodeType(port, "Vector:DensityGradient")).toBe(false);
    const pending = { nodeId: "offset", nodeType: `${kind}:Offset`, handleId: "Offset", handleType: "target" } as never;
    expect(findCompatibleHandleForPendingConnection("Vector:Constant", pending)?.id).toBe("output");
    expect(findCompatibleHandleForPendingConnection("Vector:DensityGradient", pending)).toBeNull();
  });
});

it("moves previewed positions by the connected vector", () => {
  const nodes = [node("offset", "Position:Offset", { Offset: { x: 1, y: 0, z: 1 } }), node("list", "Position:List", { Positions: [{ x: 10, z: 20 }] }),
    node("vector", "Vector:Constant", { Value: { x: 4, y: 5, z: 6 } })];
  const range = { minX: -64, maxX: 64, minZ: -64, maxZ: 64 };
  const at = (edges: Edge[]) => evaluatePositions(nodes, edges, range, 1, "offset").map(({ x, z }) => [x, z]);
  expect(at([edge("list", "offset", "Positions")])).toEqual([[11, 21]]);
  expect(at([edge("list", "offset", "Positions"), edge("vector", "offset", "Offset")])).toEqual([[14, 26]]);
});
