import { describe, expect, it } from "vitest";
import {
  fitPanelWidths,
  maxPanelWidth,
  MIN_CENTER_WIDTH,
  MIN_PANEL_WIDTH,
  PANEL_HANDLE_WIDTH,
  PANEL_RAIL_WIDTH,
} from "../panelFit";

const both = { leftWidth: 240, rightWidth: 320, leftVisible: true, rightVisible: true };

function center(containerWidth: number, fit: { left: number; right: number }): number {
  const handles = (fit.left > 0 ? PANEL_HANDLE_WIDTH : 0) + (fit.right > 0 ? PANEL_HANDLE_WIDTH : 0);
  return containerWidth - fit.left - fit.right - handles - PANEL_RAIL_WIDTH;
}

describe("fitPanelWidths", () => {
  it("draws the chosen widths when there is room", () => {
    const fit = fitPanelWidths({ containerWidth: 1400, ...both });
    expect(fit).toEqual({ left: 240, right: 320, leftAutoHidden: false, rightAutoHidden: false });
  });

  it("draws the chosen widths before the row is measured", () => {
    expect(fitPanelWidths({ containerWidth: 0, ...both })).toMatchObject({ left: 240, right: 320 });
  });

  it("shrinks both panels so the editor keeps its minimum", () => {
    const fit = fitPanelWidths({ containerWidth: 1024, ...both });
    expect(fit.leftAutoHidden).toBe(false);
    expect(fit.rightAutoHidden).toBe(false);
    expect(fit.left).toBeLessThan(240);
    expect(fit.right).toBeLessThan(320);
    expect(fit.left).toBeGreaterThanOrEqual(MIN_PANEL_WIDTH);
    expect(fit.right).toBeGreaterThanOrEqual(MIN_PANEL_WIDTH);
    expect(center(1024, fit)).toBe(MIN_CENTER_WIDTH);
  });

  it("never shrinks a panel below its minimum, even with very wide saved widths", () => {
    const fit = fitPanelWidths({ containerWidth: 1024, ...both, leftWidth: 900, rightWidth: 900 });
    expect(fit.left).toBeGreaterThanOrEqual(MIN_PANEL_WIDTH);
    expect(fit.right).toBeGreaterThanOrEqual(MIN_PANEL_WIDTH);
    expect(center(1024, fit)).toBeGreaterThanOrEqual(MIN_CENTER_WIDTH);
  });

  it("folds the right panel first when both cannot fit at minimum width", () => {
    const fit = fitPanelWidths({ containerWidth: 800, ...both });
    expect(fit.rightAutoHidden).toBe(true);
    expect(fit.right).toBe(0);
    expect(fit.leftAutoHidden).toBe(false);
    expect(center(800, fit)).toBeGreaterThanOrEqual(MIN_CENTER_WIDTH);
  });

  it("hides the left panel too when even one panel cannot fit", () => {
    const fit = fitPanelWidths({ containerWidth: 600, ...both });
    expect(fit).toEqual({ left: 0, right: 0, leftAutoHidden: true, rightAutoHidden: true });
  });

  it("does not report a panel the person turned off as auto hidden", () => {
    const fit = fitPanelWidths({ containerWidth: 600, ...both, rightVisible: false });
    expect(fit.rightAutoHidden).toBe(false);
    expect(fit.right).toBe(0);
  });

  it("keeps the right panel when the left is off and it fits alone", () => {
    const fit = fitPanelWidths({ containerWidth: 800, ...both, leftVisible: false });
    expect(fit.rightAutoHidden).toBe(false);
    expect(fit.right).toBeGreaterThanOrEqual(MIN_PANEL_WIDTH);
    expect(center(800, fit)).toBeGreaterThanOrEqual(MIN_CENTER_WIDTH);
  });

  it("raises a saved width below the minimum", () => {
    expect(fitPanelWidths({ containerWidth: 2000, ...both, leftWidth: 20 }).left).toBe(MIN_PANEL_WIDTH);
  });
});

describe("maxPanelWidth", () => {
  it("stops a drag where the editor would drop below its minimum", () => {
    const max = maxPanelWidth(1400, 320, true);
    expect(1400 - max - 320 - PANEL_HANDLE_WIDTH * 2 - PANEL_RAIL_WIDTH).toBe(MIN_CENTER_WIDTH);
  });

  it("never goes below the panel minimum", () => {
    expect(maxPanelWidth(700, 320, true)).toBe(MIN_PANEL_WIDTH);
  });

  it("is unbounded before the row is measured", () => {
    expect(maxPanelWidth(0, 320, true)).toBe(Number.POSITIVE_INFINITY);
  });
});
