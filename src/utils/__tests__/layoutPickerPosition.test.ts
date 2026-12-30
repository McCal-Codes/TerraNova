import { describe, it, expect } from "vitest";
import {
  clampLayoutPickerPosition,
  defaultLayoutPickerPosition,
  layoutPickerClearance,
} from "@/utils/layoutPickerPosition";

describe("layoutPickerPosition", () => {
  it("defaults to bottom-center with margin", () => {
    const pos = defaultLayoutPickerPosition(800, 600, 200, 32);
    expect(pos.x).toBe(300);
    expect(pos.y).toBe(556);
  });

  it("clamps custom position inside workspace", () => {
    const pos = clampLayoutPickerPosition(-50, 900, 400, 300, 120, 28);
    expect(pos.x).toBe(12);
    expect(pos.y).toBe(260);
  });
});

describe("layoutPickerClearance", () => {
  it("reserves a band at the bottom for the default position, sized from the picker", () => {
    const pos = defaultLayoutPickerPosition(800, 600, 200, 32);
    expect(layoutPickerClearance(pos, 600, 32)).toEqual({ top: 0, bottom: 56 });
    // A taller picker reserves more; nothing is a fixed height.
    const tall = defaultLayoutPickerPosition(800, 600, 200, 48);
    expect(layoutPickerClearance(tall, 600, 48)).toEqual({ top: 0, bottom: 72 });
  });

  it("reserves the top instead when the picker is dragged to the top edge", () => {
    const pos = clampLayoutPickerPosition(100, -40, 800, 600, 200, 32);
    expect(layoutPickerClearance(pos, 600, 32)).toEqual({ top: 56, bottom: 0 });
  });

  it("reserves nothing when the picker floats mid-workspace", () => {
    expect(layoutPickerClearance({ x: 100, y: 300 }, 600, 32)).toEqual({ top: 0, bottom: 0 });
  });

  it("reserves nothing before the picker is measured or when the workspace is too short", () => {
    expect(layoutPickerClearance(null, 600, 32)).toEqual({ top: 0, bottom: 0 });
    expect(layoutPickerClearance({ x: 0, y: 12 }, 600, 0)).toEqual({ top: 0, bottom: 0 });
    const cramped = defaultLayoutPickerPosition(800, 90, 200, 32);
    expect(layoutPickerClearance(cramped, 90, 32)).toEqual({ top: 0, bottom: 0 });
  });
});
