import type { Node } from "@xyflow/react";
import { getNodeType } from "@/utils/density/evalTypes";

export interface CompareNodeOption {
  id: string;
  label: string;
}

/** Canvas annotations that have no output to preview. */
const ANNOTATION_TYPES = new Set(["comment", "frame"]);

/**
 * Nodes a Compare pane can show, with labels a person can tell apart.
 * A node's own label wins; nodes of the same type are numbered in graph order
 * instead of showing raw ids.
 */
export function compareNodeOptions(nodes: Node[]): CompareNodeOption[] {
  const previewable = nodes.filter((n) => !ANNOTATION_TYPES.has(n.type ?? ""));

  const base = previewable.map((n) => {
    const data = (n.data ?? {}) as Record<string, unknown>;
    const type = getNodeType(n) || n.type || "Node";
    const custom = typeof data.label === "string" && data.label.trim() && data.label !== type ? data.label.trim() : null;
    return custom ? `${custom} (${type})` : type;
  });

  const totals = new Map<string, number>();
  for (const label of base) totals.set(label, (totals.get(label) ?? 0) + 1);

  const seen = new Map<string, number>();
  return previewable.map((n, i) => {
    const label = base[i];
    if ((totals.get(label) ?? 0) < 2) return { id: n.id, label };
    const count = (seen.get(label) ?? 0) + 1;
    seen.set(label, count);
    return { id: n.id, label: `${label} #${count}` };
  });
}
