import type { ViewMode } from "@/stores/previewStore";

/**
 * Named sizes for the preview panel. The panel lives inside draggable splits,
 * so every decision here is made from the panel's own measured width, never
 * the window's.
 */

/** Width of the docked settings inspector. */
export const PREVIEW_INSPECTOR_WIDTH = 256;
/** Width of the inspector's collapsed rail. */
export const PREVIEW_INSPECTOR_RAIL_WIDTH = 32;
/** Narrowest viewport worth drawing a map or 3D view in. */
export const PREVIEW_MIN_VIEWPORT_WIDTH = 320;
/** Below this panel width the inspector no longer fits beside the viewport. */
export const PREVIEW_INSPECTOR_BREAKPOINT = PREVIEW_INSPECTOR_WIDTH + PREVIEW_MIN_VIEWPORT_WIDTH;

export type InspectorPlacement = "docked" | "drawer";

/**
 * Where the settings inspector goes for a panel of this width: docked beside
 * the viewport when both fit, otherwise a drawer over it. An unmeasured panel
 * (0) is treated as wide so the first paint does not flip.
 */
export function inspectorPlacement(panelWidth: number): InspectorPlacement {
  if (!(panelWidth > 0)) return "docked";
  return panelWidth >= PREVIEW_INSPECTOR_BREAKPOINT ? "docked" : "drawer";
}

/** The two layouts that each remember whether the inspector is open. */
export type InspectorLayoutKey = "split" | "full";

/** Split shares the space with the graph, so it remembers its own choice. */
export function inspectorLayoutKey(viewMode: ViewMode): InspectorLayoutKey {
  return viewMode === "split" ? "split" : "full";
}
