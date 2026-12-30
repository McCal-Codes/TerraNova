/**
 * Color scale selection for side-by-side comparison.
 *
 * Each pane used to normalize against its own min and max, so the same value
 * could land on different colors in the two panes. A shared scale makes equal
 * values equal colors; per-pane scales stay available for reading one field's
 * own structure.
 */

export interface ValueRange {
  min: number;
  max: number;
}

function isUsable(range: ValueRange | null | undefined): range is ValueRange {
  return !!range && Number.isFinite(range.min) && Number.isFinite(range.max);
}

/** The smallest range that covers both panes, or the one that exists. */
export function sharedScale(
  a: ValueRange | null | undefined,
  b: ValueRange | null | undefined,
): ValueRange | null {
  const hasA = isUsable(a);
  const hasB = isUsable(b);
  if (hasA && hasB) return { min: Math.min(a.min, b.min), max: Math.max(a.max, b.max) };
  if (hasA) return { min: a.min, max: a.max };
  if (hasB) return { min: b.min, max: b.max };
  return null;
}

/** Position of `value` on `scale`, clamped to 0..1. A flat scale maps to the middle. */
export function normalizeToScale(value: number, scale: ValueRange): number {
  const span = scale.max - scale.min;
  if (!(span > 0)) return 0.5;
  const t = (value - scale.min) / span;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}
