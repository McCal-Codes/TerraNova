import type { BiomeRangeEntry } from "@/stores/slices/types";
import { resolveBiomeAt } from "@/utils/biomeRangeDomain";

/**
 * How two biomes share a column near their border.
 *
 * Measured against Hytale 0.8.1 with one-colour tint biomes and a transition
 * distance of 16: the neighbour's share is about 0.48 on the border and falls
 * in a straight line to nothing 8 blocks in, for the tint and for the terrain
 * surface alike. So the blend is linear across the transition distance,
 * centred on the border. Only a transition distance of 16 has been measured.
 */
export interface BiomeBlend {
  primary: string;
  /** The biome across the nearest border, or null when none is in reach. */
  secondary: string | null;
  /** Share of `secondary`, 0 to 0.5. */
  secondaryWeight: number;
  /** Blocks to the nearest border, or null when the selector is flat here. */
  borderDistance: number | null;
}

/** Share of the neighbouring biome at `distance` blocks from the border. */
export function neighborBiomeWeight(distance: number, transitionDistance: number): number {
  const half = transitionDistance / 2;
  if (!(half > 0) || !(distance < half)) return 0;
  return 0.5 * (1 - Math.max(0, distance) / half);
}

/**
 * Blend at one column. `selector(x, z)` is the world structure's selector
 * density. The distance to the border is the selector's distance from the
 * nearest range edge divided by its slope, which holds while the selector is
 * close to linear across the transition, as it is for the usual smooth noise.
 */
export function biomeBlendAt(
  selector: (x: number, z: number) => number,
  ranges: BiomeRangeEntry[],
  defaultBiome: string,
  transitionDistance: number,
  x: number,
  z: number,
): BiomeBlend {
  const value = selector(x, z);
  const primary = resolveBiomeAt(value, ranges, defaultBiome);
  const none: BiomeBlend = { primary, secondary: null, secondaryWeight: 0, borderDistance: null };
  if (!(transitionDistance > 0)) return none;

  let edge: number | null = null;
  for (const range of ranges) {
    for (const candidate of [range.Min, range.Max]) {
      if (edge === null || Math.abs(value - candidate) < Math.abs(value - edge)) edge = candidate;
    }
  }
  if (edge === null) return none;

  const slope = Math.hypot(
    (selector(x + 1, z) - selector(x - 1, z)) / 2,
    (selector(x, z + 1) - selector(x, z - 1)) / 2,
  );
  if (!(slope > 0)) return none;
  const borderDistance = Math.abs(value - edge) / slope;

  // Step just past the edge to see which biome is on the other side.
  const step = Math.max(1e-6, Math.abs(edge) * 1e-6);
  const across = resolveBiomeAt(value >= edge ? edge - step : edge + step, ranges, defaultBiome);
  if (across === primary) return { ...none, borderDistance };

  const secondaryWeight = neighborBiomeWeight(borderDistance, transitionDistance);
  return {
    primary,
    secondary: secondaryWeight > 0 ? across : null,
    secondaryWeight,
    borderDistance,
  };
}
