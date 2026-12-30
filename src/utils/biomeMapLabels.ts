import type { BiomeSelectorMapResult } from "@/utils/biomeSelectorPreview";

/** What the selector map writes on its biomes. */
export const BIOME_MAP_LABEL_MODES = ["off", "numbers", "names"] as const;
export type BiomeMapLabelMode = (typeof BIOME_MAP_LABEL_MODES)[number];

/** Where a label sits best on one biome: the point farthest from any border. All values in map pixels. */
export interface BiomeLabelAnchor {
  /** Index into the ranges, or -1 for pixels no range claimed. */
  index: number;
  x: number;
  y: number;
  /** Distance from the point to the nearest other biome or map edge. */
  radius: number;
  /** Center and length of the unbroken run of this biome along the point's row. */
  runCenter: number;
  runLength: number;
}

type MapCells = Pick<BiomeSelectorMapResult, "width" | "height" | "biomeIndices">;

/** One anchor per biome present on the map, in the middle of its roomiest patch. */
export function biomeLabelAnchors({ width, height, biomeIndices }: MapCells): BiomeLabelAnchor[] {
  // Two-pass distance transform (chessboard distance); the map edge counts as a border.
  const distance = new Float32Array(width * height);
  const reach = (x: number, y: number, dx: number, dy: number) => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) return 0;
    const n = ny * width + nx;
    return biomeIndices[n] === biomeIndices[y * width + x] ? distance[n] : 0;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      distance[y * width + x] =
        1 + Math.min(reach(x, y, -1, 0), reach(x, y, -1, -1), reach(x, y, 0, -1), reach(x, y, 1, -1));
    }
  }
  const best = new Map<number, number>();
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      distance[i] = Math.min(
        distance[i],
        1 + Math.min(reach(x, y, 1, 0), reach(x, y, 1, 1), reach(x, y, 0, 1), reach(x, y, -1, 1)),
      );
      const current = best.get(biomeIndices[i]);
      if (current === undefined || distance[i] > distance[current]) best.set(biomeIndices[i], i);
    }
  }

  return [...best].map(([index, i]) => {
    const x = i % width;
    const y = Math.floor(i / width);
    let left = x;
    let right = x;
    while (left > 0 && biomeIndices[y * width + left - 1] === index) left--;
    while (right < width - 1 && biomeIndices[y * width + right + 1] === index) right++;
    return {
      index,
      x: x + 0.5,
      y: y + 0.5,
      radius: distance[i] - 0.5,
      runCenter: (left + right + 1) / 2,
      runLength: right - left + 1,
    };
  });
}

/** Drawn size of a label in CSS pixels; the component uses the same numbers. */
export const BIOME_LABEL_HEIGHT = 18;
const CHAR_WIDTH = 6.5;
const LABEL_PADDING = 12;
/** A number may stick out of a thin biome, such as a river, by a few pixels. */
const MIN_NUMBER_RADIUS = 5;
const LABEL_GAP = 2;

export function biomeLabelWidth(text: string): number {
  return Math.max(BIOME_LABEL_HEIGHT, Math.ceil(text.length * CHAR_WIDTH + LABEL_PADDING));
}

export interface PlacedBiomeLabel {
  index: number;
  text: string;
  /** Center and width in CSS pixels of the drawn map. */
  x: number;
  y: number;
  width: number;
}

/**
 * Labels that fit a map drawn `size` CSS pixels wide, roomiest biome first.
 * A name that does not fit inside its biome falls back to the biome's number,
 * and a label that would cover another, or a biome too thin for one, is left
 * out: the key still lists that biome.
 */
export function placeBiomeLabels(
  anchors: readonly BiomeLabelAnchor[],
  mapWidth: number,
  size: number,
  mode: BiomeMapLabelMode,
  labelOf: (index: number) => { number: number; name: string },
): PlacedBiomeLabel[] {
  if (mode === "off" || size <= 0 || mapWidth <= 0) return [];
  const scale = size / mapWidth;
  const placed: PlacedBiomeLabel[] = [];
  const half = BIOME_LABEL_HEIGHT / 2;

  const tryPlace = (index: number, text: string, cx: number, cy: number): boolean => {
    const width = biomeLabelWidth(text);
    if (width > size) return false;
    const x = Math.max(width / 2, Math.min(size - width / 2, cx));
    const y = Math.max(half, Math.min(size - half, cy));
    const covers = placed.some(
      (p) => Math.abs(p.x - x) < (p.width + width) / 2 + LABEL_GAP && Math.abs(p.y - y) < BIOME_LABEL_HEIGHT + LABEL_GAP,
    );
    if (covers) return false;
    placed.push({ index, text, x, y, width });
    return true;
  };

  for (const anchor of [...anchors].sort((a, b) => b.radius - a.radius)) {
    const { number, name } = labelOf(anchor.index);
    const y = anchor.y * scale;
    const nameFits =
      mode === "names" && name !== "" && anchor.radius * scale >= half && anchor.runLength * scale >= biomeLabelWidth(name);
    if (nameFits && tryPlace(anchor.index, name, anchor.runCenter * scale, y)) continue;
    if (anchor.radius * scale >= MIN_NUMBER_RADIUS) tryPlace(anchor.index, String(number), anchor.x * scale, y);
  }
  return placed;
}

/**
 * Names short enough for the map: a first word shared by several biomes
 * ("Taiga1_Shore", "Taiga1_River") says nothing there, so it is dropped.
 */
export function shortBiomeNames(names: readonly string[]): string[] {
  const prefixOf = (name: string) => {
    const cut = name.indexOf("_");
    return cut > 0 && cut < name.length - 1 ? name.slice(0, cut + 1) : "";
  };
  const counts = new Map<string, number>();
  for (const name of new Set(names)) counts.set(prefixOf(name), (counts.get(prefixOf(name)) ?? 0) + 1);
  return names.map((name) => {
    const prefix = prefixOf(name);
    const short = prefix && (counts.get(prefix) ?? 0) > 1 ? name.slice(prefix.length) : name;
    return short.replace(/_/g, " ");
  });
}
