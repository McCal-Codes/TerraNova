import { describe, it, expect } from "vitest";
import { normalizeToScale, sharedScale } from "../compareScale";

describe("sharedScale", () => {
  it("covers both panes", () => {
    expect(sharedScale({ min: 0, max: 10 }, { min: 0, max: 20 })).toEqual({ min: 0, max: 20 });
    expect(sharedScale({ min: -3, max: 1 }, { min: 0, max: 0.5 })).toEqual({ min: -3, max: 1 });
  });

  it("uses the pane that has data when the other is empty or not finite", () => {
    expect(sharedScale({ min: 1, max: 2 }, null)).toEqual({ min: 1, max: 2 });
    expect(sharedScale(null, { min: 1, max: 2 })).toEqual({ min: 1, max: 2 });
    expect(sharedScale({ min: NaN, max: 2 }, { min: 4, max: 5 })).toEqual({ min: 4, max: 5 });
    expect(sharedScale(null, null)).toBeNull();
  });

  it("gives an equal value the same position in both panes", () => {
    // The audit's case: ranges 0-10 and 0-20, value 10. Per-pane scales put it
    // at the top on the left and the middle on the right.
    const a = { min: 0, max: 10 };
    const b = { min: 0, max: 20 };
    expect(normalizeToScale(10, a)).toBe(1);
    expect(normalizeToScale(10, b)).toBe(0.5);

    const shared = sharedScale(a, b)!;
    expect(normalizeToScale(10, shared)).toBe(0.5);
  });
});

describe("normalizeToScale", () => {
  it("maps a flat scale to the middle", () => {
    expect(normalizeToScale(7, { min: 7, max: 7 })).toBe(0.5);
  });

  it("clamps values outside the scale", () => {
    expect(normalizeToScale(-5, { min: 0, max: 1 })).toBe(0);
    expect(normalizeToScale(5, { min: 0, max: 1 })).toBe(1);
  });
});
