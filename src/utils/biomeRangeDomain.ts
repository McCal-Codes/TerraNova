import type { BiomeRangeEntry, NoiseRangeConfig } from "@/stores/slices/types";

export const BIOME_RANGE_AXIS_MIN = -1;
export const BIOME_RANGE_AXIS_MAX = 1;
export const DEFAULT_MIN_GAP = 0.02;

export type BiomeDragMode = "min" | "max" | "move";

export interface BiomeRangeGap {
  start: number;
  end: number;
}

export interface BiomeRangeOverlap {
  biomeA: string;
  biomeB: string;
  start: number;
  end: number;
}

export interface BiomeRangeValidation {
  gaps: BiomeRangeGap[];
  overlaps: BiomeRangeOverlap[];
  uncoveredSpan: BiomeRangeGap | null;
  defaultNotListed: boolean;
  duplicateNames: string[];
  missingBiomeFiles: string[];
  unassignedProjectBiomes: string[];
}

/** Deterministic HSL color from biome name */
export function biomeColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0;
  }
  const h = ((hash % 360) + 360) % 360;
  return `hsl(${h}, 58%, 58%)`;
}

/** Map a noise value to a percentage for UI layout; values past the drawn axis sit at its ends. */
export function biomeRangePct(v: number): number {
  return ((clampAxis(v) + 1) / 2) * 100;
}

export function clampAxis(v: number): number {
  return Math.max(BIOME_RANGE_AXIS_MIN, Math.min(BIOME_RANGE_AXIS_MAX, v));
}

export function estimateCoveragePercent(range: Pick<BiomeRangeEntry, "Min" | "Max">): number {
  const width = Math.max(0, clampAxis(range.Max) - clampAxis(range.Min));
  return (width / (BIOME_RANGE_AXIS_MAX - BIOME_RANGE_AXIS_MIN)) * 100;
}

/**
 * Ranges as drawn on the axis: clamped to it and sorted. A view for layout and
 * validation only. Shipped world structures use limits such as -2 and 2, so
 * never store or save the result in place of the real ranges.
 */
export function normalizeRanges(
  ranges: BiomeRangeEntry[],
  minGap = DEFAULT_MIN_GAP,
): BiomeRangeEntry[] {
  return [...ranges]
    .map((r) => ({
      Biome: r.Biome,
      Min: clampAxis(r.Min),
      Max: clampAxis(Math.max(r.Min + minGap, r.Max)),
    }))
    .sort((a, b) => a.Min - b.Min || a.Max - b.Max);
}

export function resolveBiomeAt(
  value: number,
  ranges: BiomeRangeEntry[],
  defaultBiome: string,
): string {
  for (const r of ranges) {
    if (value >= r.Min && value <= r.Max) return r.Biome;
  }
  return defaultBiome;
}

export function resolveBiomeIndexAt(
  value: number,
  ranges: BiomeRangeEntry[],
): number | null {
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (value >= r.Min && value <= r.Max) return i;
  }
  return null;
}

function findGaps(sorted: BiomeRangeEntry[]): BiomeRangeGap[] {
  const gaps: BiomeRangeGap[] = [];
  if (sorted.length === 0) return gaps;

  if (sorted[0].Min > BIOME_RANGE_AXIS_MIN) {
    gaps.push({ start: BIOME_RANGE_AXIS_MIN, end: sorted[0].Min });
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const end = sorted[i].Max;
    const nextStart = sorted[i + 1].Min;
    if (nextStart > end) {
      gaps.push({ start: end, end: nextStart });
    }
  }

  const last = sorted[sorted.length - 1];
  if (last.Max < BIOME_RANGE_AXIS_MAX) {
    gaps.push({ start: last.Max, end: BIOME_RANGE_AXIS_MAX });
  }

  return gaps;
}

function findOverlaps(sorted: BiomeRangeEntry[]): BiomeRangeOverlap[] {
  const overlaps: BiomeRangeOverlap[] = [];
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      const start = Math.max(a.Min, b.Min);
      const end = Math.min(a.Max, b.Max);
      if (end > start) {
        overlaps.push({ biomeA: a.Biome, biomeB: b.Biome, start, end });
      }
    }
  }
  return overlaps;
}

export function validateBiomeRanges(
  ranges: BiomeRangeEntry[],
  config: NoiseRangeConfig | null,
  options?: { projectBiomeNames?: string[] },
): BiomeRangeValidation {
  const sorted = normalizeRanges(ranges);
  const gaps = findGaps(sorted);
  const overlaps = findOverlaps(sorted);

  const fullSpanCovered =
    sorted.length > 0 &&
    sorted[0].Min <= BIOME_RANGE_AXIS_MIN &&
    sorted[sorted.length - 1].Max >= BIOME_RANGE_AXIS_MAX &&
    gaps.length === 0;

  const uncoveredSpan = fullSpanCovered || sorted.length === 0
    ? null
    : gaps.reduce(
        (largest, gap) => {
          const width = gap.end - gap.start;
          const largestWidth = largest.end - largest.start;
          return width > largestWidth ? gap : largest;
        },
        gaps[0] ?? { start: BIOME_RANGE_AXIS_MIN, end: BIOME_RANGE_AXIS_MAX },
      );

  const names = ranges.map((r) => r.Biome.trim()).filter(Boolean);
  const seen = new Set<string>();
  const duplicateNames: string[] = [];
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key)) duplicateNames.push(name);
    seen.add(key);
  }

  const defaultBiome = config?.DefaultBiome?.trim() ?? "";
  const defaultNotListed =
    ranges.length > 0 &&
    defaultBiome.length > 0 &&
    !ranges.some((r) => r.Biome.trim().toLowerCase() === defaultBiome.toLowerCase());

  const projectSet = new Set(
    (options?.projectBiomeNames ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean),
  );
  const missingBiomeFiles =
    projectSet.size > 0
      ? names.filter((n) => !projectSet.has(n.toLowerCase()))
      : [];

  const rangeNameSet = new Set(names.map((n) => n.toLowerCase()));

  return {
    gaps,
    overlaps,
    uncoveredSpan,
    defaultNotListed,
    duplicateNames: [...new Set(duplicateNames)],
    missingBiomeFiles,
    unassignedProjectBiomes: options?.projectBiomeNames?.filter(
      (n) => !rangeNameSet.has(n.trim().toLowerCase()),
    ) ?? [],
  };
}

export function splitEqual(count: number): Array<{ Min: number; Max: number }> {
  const n = Math.max(1, Math.floor(count));
  const span = BIOME_RANGE_AXIS_MAX - BIOME_RANGE_AXIS_MIN;
  const width = span / n;
  const slots: Array<{ Min: number; Max: number }> = [];
  for (let i = 0; i < n; i++) {
    const min = BIOME_RANGE_AXIS_MIN + i * width;
    const max = i === n - 1 ? BIOME_RANGE_AXIS_MAX : BIOME_RANGE_AXIS_MIN + (i + 1) * width;
    slots.push({ Min: min, Max: max });
  }
  return slots;
}

export function splitWeighted(
  entries: Array<{ biome: string; weight: number }>,
): BiomeRangeEntry[] {
  const total = entries.reduce((sum, e) => sum + Math.max(0, e.weight), 0);
  if (total <= 0 || entries.length === 0) return [];

  const span = BIOME_RANGE_AXIS_MAX - BIOME_RANGE_AXIS_MIN;
  let cursor = BIOME_RANGE_AXIS_MIN;
  return entries.map((entry, index) => {
    const isLast = index === entries.length - 1;
    const width = isLast
      ? BIOME_RANGE_AXIS_MAX - cursor
      : (Math.max(0, entry.weight) / total) * span;
    const min = cursor;
    const max = isLast ? BIOME_RANGE_AXIS_MAX : cursor + width;
    cursor = max;
    return { Biome: entry.biome, Min: min, Max: max };
  });
}

/**
 * Moves a range by a drag. A limit that lies past the drawn axis shows at the
 * axis end, so dragging it inward starts there, and it keeps its real value
 * while it stays at the end.
 */
export function applyDragDelta(
  orig: Pick<BiomeRangeEntry, "Min" | "Max">,
  mode: BiomeDragMode,
  delta: number,
  minGap = DEFAULT_MIN_GAP,
): Pick<BiomeRangeEntry, "Min" | "Max"> {
  let newMin = orig.Min;
  let newMax = orig.Max;
  if (delta === 0) return { Min: newMin, Max: newMax };

  const lowest = Math.min(BIOME_RANGE_AXIS_MIN, orig.Min);
  const highest = Math.max(BIOME_RANGE_AXIS_MAX, orig.Max);

  if (mode === "move") {
    const w = orig.Max - orig.Min;
    newMin = Math.max(lowest, Math.min(highest - w, orig.Min + delta));
    newMax = newMin + w;
  } else if (mode === "min") {
    const dragged = clampAxis(orig.Min) + delta;
    newMin = dragged <= BIOME_RANGE_AXIS_MIN ? lowest : Math.min(orig.Max - minGap, dragged);
  } else {
    const dragged = clampAxis(orig.Max) + delta;
    newMax = dragged >= BIOME_RANGE_AXIS_MAX ? highest : Math.max(orig.Min + minGap, dragged);
  }

  return { Min: newMin, Max: newMax };
}

export function clampMinInput(
  value: number,
  currentMax: number,
  minGap = DEFAULT_MIN_GAP,
): number {
  return Math.max(BIOME_RANGE_AXIS_MIN, Math.min(currentMax - minGap, value));
}

export function clampMaxInput(
  value: number,
  currentMin: number,
  minGap = DEFAULT_MIN_GAP,
): number {
  return Math.min(BIOME_RANGE_AXIS_MAX, Math.max(currentMin + minGap, value));
}

/** Close the largest gap by extending adjacent ranges to meet at the midpoint. */
export function closeLargestGap(ranges: BiomeRangeEntry[]): BiomeRangeEntry[] {
  const sorted = [...ranges].sort((a, b) => a.Min - b.Min || a.Max - b.Max);
  const gaps = findGaps(normalizeRanges(ranges));
  if (gaps.length === 0) return sorted;

  const gap = gaps.reduce((largest, g) =>
    g.end - g.start > largest.end - largest.start ? g : largest,
  );

  const midpoint = (gap.start + gap.end) / 2;
  return sorted.map((r) => {
    if (Math.abs(clampAxis(r.Max) - gap.start) < 1e-9) return { ...r, Max: midpoint };
    if (Math.abs(clampAxis(r.Min) - gap.end) < 1e-9) return { ...r, Min: midpoint };
    return r;
  });
}

/** Split all ranges equally, preserving biome names in sorted order. */
export function splitRangesEqually(ranges: BiomeRangeEntry[]): BiomeRangeEntry[] {
  const sorted = normalizeRanges(ranges);
  const slots = splitEqual(sorted.length || 1);
  if (sorted.length === 0) return [];
  return sorted.map((r, i) => ({
    Biome: r.Biome,
    Min: slots[i]?.Min ?? r.Min,
    Max: slots[i]?.Max ?? r.Max,
  }));
}
