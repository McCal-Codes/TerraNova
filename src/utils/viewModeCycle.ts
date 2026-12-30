import type { ViewMode } from "@/stores/previewStore";

/** The modes "Cycle View Mode" steps through, in order. */
export const VIEW_MODE_CYCLE: readonly ViewMode[] = ["graph", "preview", "split"];

/**
 * Next mode for "Cycle View Mode". Compare and JSON are picked from the layout
 * picker, not the cycle, so cycling from either one returns to the graph.
 */
export function nextViewMode(current: ViewMode): ViewMode {
  const index = VIEW_MODE_CYCLE.indexOf(current);
  return VIEW_MODE_CYCLE[(index + 1) % VIEW_MODE_CYCLE.length];
}
