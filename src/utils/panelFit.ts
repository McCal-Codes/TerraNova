/**
 * Decides how wide the side panels are drawn for the space the window has.
 *
 * The widths a person dragged are a preference and are never changed here:
 * this returns what to draw now. Widen the window and the panels come back.
 * The editor in the middle is the work area, so it keeps a minimum width and
 * the side panels give way first: they shrink toward their minimum, then the
 * right panel folds to its rail, then the left panel hides.
 */

export const MIN_PANEL_WIDTH = 180;
/** Narrowest editor that still fits its toolbar row, a preview and the layout picker. */
export const MIN_CENTER_WIDTH = 480;
/** Drag handle beside each open side panel. */
export const PANEL_HANDLE_WIDTH = 5;
/** Rail that holds the show/hide button for the right panel; always drawn. */
export const PANEL_RAIL_WIDTH = 32;

export interface PanelFitInput {
  /** Measured width of the whole layout row. 0 or less means not measured yet. */
  containerWidth: number;
  leftWidth: number;
  rightWidth: number;
  leftVisible: boolean;
  rightVisible: boolean;
}

export interface PanelFit {
  /** Width to draw, or 0 when the panel is not drawn. */
  left: number;
  right: number;
  /** True when the person has the panel on but there is no room for it. */
  leftAutoHidden: boolean;
  rightAutoHidden: boolean;
}

function chromeWidth(leftOpen: boolean, rightOpen: boolean): number {
  return PANEL_RAIL_WIDTH + (leftOpen ? PANEL_HANDLE_WIDTH : 0) + (rightOpen ? PANEL_HANDLE_WIDTH : 0);
}

export function fitPanelWidths(input: PanelFitInput): PanelFit {
  const { containerWidth, leftVisible, rightVisible } = input;
  const wantLeft = leftVisible ? Math.max(MIN_PANEL_WIDTH, input.leftWidth) : 0;
  const wantRight = rightVisible ? Math.max(MIN_PANEL_WIDTH, input.rightWidth) : 0;

  // Not measured yet: draw what was asked for rather than flashing a collapsed layout.
  if (!(containerWidth > 0)) {
    return { left: wantLeft, right: wantRight, leftAutoHidden: false, rightAutoHidden: false };
  }

  let leftOpen = leftVisible;
  let rightOpen = rightVisible;
  const budget = () => containerWidth - MIN_CENTER_WIDTH - chromeWidth(leftOpen, rightOpen);
  const minimum = () => (leftOpen ? MIN_PANEL_WIDTH : 0) + (rightOpen ? MIN_PANEL_WIDTH : 0);

  if (rightOpen && minimum() > budget()) rightOpen = false;
  if (leftOpen && minimum() > budget()) leftOpen = false;

  let left = leftOpen ? wantLeft : 0;
  let right = rightOpen ? wantRight : 0;
  const over = left + right - budget();
  if (over > 0) {
    // Take the shortfall from each panel in proportion to what it has above its minimum.
    const spareLeft = leftOpen ? left - MIN_PANEL_WIDTH : 0;
    const spareRight = rightOpen ? right - MIN_PANEL_WIDTH : 0;
    const spare = spareLeft + spareRight;
    if (spare > 0) {
      const fromLeft = Math.min(spareLeft, Math.round((over * spareLeft) / spare));
      left -= fromLeft;
      right -= Math.min(spareRight, over - fromLeft);
    }
  }

  return {
    left,
    right,
    leftAutoHidden: leftVisible && !leftOpen,
    rightAutoHidden: rightVisible && !rightOpen,
  };
}

/** Widest a panel may be dragged while the other stays as drawn and the editor keeps its minimum. */
export function maxPanelWidth(containerWidth: number, otherDrawnWidth: number, otherOpen: boolean): number {
  if (!(containerWidth > 0)) return Number.POSITIVE_INFINITY;
  const room = containerWidth - MIN_CENTER_WIDTH - chromeWidth(true, otherOpen) - (otherOpen ? otherDrawnWidth : 0);
  return Math.max(MIN_PANEL_WIDTH, room);
}
