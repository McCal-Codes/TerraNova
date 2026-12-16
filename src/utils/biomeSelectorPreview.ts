import type { Node, Edge } from "@xyflow/react";
import type { BiomeRangeEntry } from "@/stores/slices/types";
import { evaluateDensityGrid } from "@/utils/density/evaluateGrid";
import type { EvaluationOptions } from "@/utils/densityEvaluator";
import { resolveBiomeAt, resolveBiomeIndexAt } from "@/utils/biomeRangeDomain";
import { biomeColor } from "@/utils/biomeRangeColors";
import { biomeBlendAt } from "@/utils/biomeBlend";

export interface BiomeSelectorMapResult {
  width: number;
  height: number;
  /** Biome index per pixel, -1 = default / unassigned */
  biomeIndices: Int16Array;
  /** Raw selector noise per pixel */
  noiseValues: Float32Array;
  /** Unique biome names in index order */
  biomeNames: string[];
  /** World blocks covered by one pixel. */
  blocksPerPixel: number;
}

export interface BuildBiomeSelectorMapOptions {
  resolution?: number;
  rangeMin?: number;
  rangeMax?: number;
  defaultBiome?: string;
  rootNodeId?: string;
  /** Seed and resolved imports, so a selector that is an Imported density evaluates. */
  evalOptions?: EvaluationOptions;
}

function hslToRgb(hsl: string): [number, number, number] {
  const match = /hsl\((\d+),\s*(\d+)%,\s*(\d+)%\)/.exec(hsl);
  if (!match) return [128, 128, 128];
  const h = Number(match[1]) / 360;
  const s = Number(match[2]) / 100;
  const l = Number(match[3]) / 100;

  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

/** The selector density sampled over the map, before any range is applied. */
export interface SelectorNoise {
  resolution: number;
  values: Float32Array;
  blocksPerPixel: number;
}

/** The slow half of a selector map: evaluates the graph once per pixel. */
export function sampleSelectorNoise(
  nodes: Node[],
  edges: Edge[],
  options?: Omit<BuildBiomeSelectorMapOptions, "defaultBiome">,
): SelectorNoise {
  const resolution = options?.resolution ?? 64;
  const rangeMin = options?.rangeMin ?? -256;
  const rangeMax = options?.rangeMax ?? 256;

  const grid = evaluateDensityGrid(
    nodes,
    edges,
    resolution,
    rangeMin,
    rangeMax,
    0,
    options?.rootNodeId,
    options?.evalOptions,
  );
  return { resolution, values: grid.values, blocksPerPixel: (rangeMax - rangeMin) / resolution };
}

/** The fast half: gives every sample its biome, so moving a range needs no new sampling. */
export function classifySelectorNoise(
  noise: SelectorNoise,
  ranges: BiomeRangeEntry[],
  defaultBiome = "",
): BiomeSelectorMapResult {
  const { resolution, values, blocksPerPixel } = noise;
  const biomeNames = [...ranges.map((r) => r.Biome)];
  if (defaultBiome && !biomeNames.includes(defaultBiome)) {
    biomeNames.push(defaultBiome);
  }

  const biomeIndices = new Int16Array(resolution * resolution);
  for (let i = 0; i < values.length; i++) {
    biomeIndices[i] = resolveBiomeIndexAt(values[i], ranges) ?? -1;
  }

  return {
    width: resolution,
    height: resolution,
    biomeIndices,
    noiseValues: values,
    biomeNames,
    blocksPerPixel,
  };
}

export function buildBiomeSelectorMap(
  nodes: Node[],
  edges: Edge[],
  ranges: BiomeRangeEntry[],
  options?: BuildBiomeSelectorMapOptions,
): BiomeSelectorMapResult {
  return classifySelectorNoise(sampleSelectorNoise(nodes, edges, options), ranges, options?.defaultBiome);
}

export function biomeSelectorMapToImageData(
  map: BiomeSelectorMapResult,
  ranges: BiomeRangeEntry[],
  defaultBiome: string,
  /** The structure's transition distance in blocks; borders fade across it as in game. */
  transitionDistance = 0,
): ImageData {
  const { width, height, biomeIndices } = map;
  const data = new Uint8ClampedArray(width * height * 4);
  const rgbByBiome = new Map<string, [number, number, number]>();
  const rgbOf = (name: string) => {
    let rgb = rgbByBiome.get(name);
    if (!rgb) {
      rgb = hslToRgb(biomeColor(name));
      rgbByBiome.set(name, rgb);
    }
    return rgb;
  };
  // The blend works in pixels here, so the distance is converted once.
  const transitionPixels = map.blocksPerPixel > 0 ? transitionDistance / map.blocksPerPixel : 0;
  const noiseAt = (x: number, y: number) =>
    map.noiseValues[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))] ?? 0;

  for (let i = 0; i < biomeIndices.length; i++) {
    const idx = biomeIndices[i];
    const biomeName =
      idx >= 0 && idx < ranges.length
        ? ranges[idx].Biome
        : defaultBiome || "default";
    let [r, g, b] = rgbOf(biomeName);
    if (transitionPixels > 0) {
      const blend = biomeBlendAt(noiseAt, ranges, defaultBiome || "default", transitionPixels, i % width, Math.floor(i / width));
      if (blend.secondary) {
        // Colours mix by their squares, which is how the game's tint blends.
        const other = rgbOf(blend.secondary);
        const w = blend.secondaryWeight;
        r = Math.sqrt((1 - w) * r * r + w * other[0] * other[0]);
        g = Math.sqrt((1 - w) * g * g + w * other[1] * other[1]);
        b = Math.sqrt((1 - w) * b * b + w * other[2] * other[2]);
      }
    }
    const o = i * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = 255;
  }

  return new ImageData(data, width, height);
}

export function biomeAtMapPixel(
  map: BiomeSelectorMapResult,
  ranges: BiomeRangeEntry[],
  defaultBiome: string,
  x: number,
  y: number,
): { biome: string; noise: number; index: number | null } {
  const px = Math.max(0, Math.min(map.width - 1, x));
  const py = Math.max(0, Math.min(map.height - 1, y));
  const i = py * map.width + px;
  const noise = map.noiseValues[i] ?? 0;
  const index = resolveBiomeIndexAt(noise, ranges);
  const biome = index !== null ? ranges[index].Biome : resolveBiomeAt(noise, ranges, defaultBiome);
  return { biome, noise, index };
}

export interface SampledBiomeShare {
  /** Index into `ranges`, or null for pixels no range claimed. */
  index: number | null;
  biome: string;
  /** Fraction of sampled pixels, 0..1. */
  share: number;
  isFallback: boolean;
}

/**
 * How much of the sampled map each range actually covers.
 *
 * This is a different number from a range's band width on the selector axis:
 * a wide band the noise rarely reaches covers little of the map, and pixels
 * outside every band go to the fallback (`DefaultBiome`). Returns one entry
 * per range in order, then a fallback entry when any pixel is unclaimed.
 */
export function sampledBiomeShare(
  map: Pick<BiomeSelectorMapResult, "biomeIndices">,
  ranges: Pick<BiomeRangeEntry, "Biome">[],
  defaultBiome: string,
): SampledBiomeShare[] {
  const total = map.biomeIndices.length;
  const counts = new Array<number>(ranges.length).fill(0);
  let fallback = 0;
  for (let i = 0; i < total; i++) {
    const idx = map.biomeIndices[i];
    if (idx >= 0 && idx < ranges.length) counts[idx]++;
    else fallback++;
  }

  const shares: SampledBiomeShare[] = ranges.map((r, index) => ({
    index,
    biome: r.Biome,
    share: total > 0 ? counts[index] / total : 0,
    isFallback: false,
  }));
  if (fallback > 0) {
    shares.push({ index: null, biome: defaultBiome, share: fallback / total, isFallback: true });
  }
  return shares;
}

/** A share as a label: "0%" only when it is exactly zero, "<1%" for a sliver. */
export function formatSharePercent(share: number): string {
  if (share <= 0) return "0%";
  const pct = share * 100;
  if (pct < 1) return "<1%";
  if (pct > 99 && share < 1) return ">99%";
  return `${Math.round(pct)}%`;
}
