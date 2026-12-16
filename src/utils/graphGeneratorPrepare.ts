import type { Edge, Node } from "@xyflow/react";
import { jsonToGraph } from "@/utils/jsonToGraph";

/** Fields of a graph generator that hold a density asset. */
const DENSITY_SLOTS = new Set(["Density", "FieldFunction", "Scalar"]);

export interface PreparedDensity {
  __graph: { nodes: Node[]; edges: Edge[] };
}

/**
 * Returns a copy of a graph generator asset with every density inside it
 * converted to an evaluator graph, so the density evaluator (which may run in a
 * worker and does not parse asset JSON) can evaluate them. A density that does
 * not convert is left out and reads 0.
 */
export function prepareGraphGenerator(generator: unknown): unknown {
  let nextId = 0;
  const walk = (value: unknown, slot: string | null): unknown => {
    if (Array.isArray(value)) return value.map((entry) => walk(entry, null));
    if (!value || typeof value !== "object") return value;
    const record = value as Record<string, unknown>;
    if (slot && DENSITY_SLOTS.has(slot) && typeof record.Type === "string") {
      try {
        const { nodes, edges } = jsonToGraph(record as never, 0, 0, `gg${nextId++}`, "Density");
        return { __graph: { nodes, edges } } satisfies PreparedDensity;
      } catch {
        return {};
      }
    }
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(record)) out[key] = walk(child, key);
    return out;
  };
  return walk(generator, null);
}

/** Names of the graph generator assets a set of nodes refers to. */
export function collectGraphGeneratorNames(nodes: Node[]): string[] {
  const names = new Set<string>();
  for (const node of nodes) {
    const data = node.data as Record<string, unknown> | undefined;
    if (data?.type !== "Graph") continue;
    const generator = (data.fields as Record<string, unknown> | undefined)?.GraphGenerator;
    if (!generator || typeof generator !== "object") continue;
    const name = (generator as Record<string, unknown>).ImportName;
    if (typeof name === "string" && name.trim()) names.add(name.trim());
  }
  return [...names].sort();
}
