import { describe, expect, it } from "vitest";
import { biomeBlendAt, neighborBiomeWeight } from "@/utils/biomeBlend";

const ranges = [
  { Biome: "Plains", Min: -1, Max: 0 },
  { Biome: "Desert", Min: 0, Max: 1 },
];
// A selector that rises 0.01 per block along x: the border is the line x = 0.
const ramp = (x: number) => x * 0.01;

describe("neighborBiomeWeight", () => {
  it("is half on the border and gone at half the transition distance", () => {
    expect(neighborBiomeWeight(0, 16)).toBe(0.5);
    expect(neighborBiomeWeight(4, 16)).toBe(0.25);
    expect(neighborBiomeWeight(8, 16)).toBe(0);
    expect(neighborBiomeWeight(20, 16)).toBe(0);
  });

  it("gives no blend without a transition distance", () => {
    expect(neighborBiomeWeight(0, 0)).toBe(0);
  });
});

describe("biomeBlendAt", () => {
  it("blends toward the biome across the border", () => {
    const blend = biomeBlendAt(ramp, ranges, "Plains", 16, -4, 0);
    expect(blend.primary).toBe("Plains");
    expect(blend.secondary).toBe("Desert");
    expect(blend.borderDistance).toBeCloseTo(4, 6);
    expect(blend.secondaryWeight).toBeCloseTo(0.25, 6);
  });

  it("names the other side from the far side of the border too", () => {
    const blend = biomeBlendAt(ramp, ranges, "Plains", 16, 2, 0);
    expect(blend.primary).toBe("Desert");
    expect(blend.secondary).toBe("Plains");
    expect(blend.secondaryWeight).toBeCloseTo(0.375, 6);
  });

  it("is one biome away from the border", () => {
    const blend = biomeBlendAt(ramp, ranges, "Plains", 16, -40, 0);
    expect(blend.secondary).toBeNull();
    expect(blend.secondaryWeight).toBe(0);
  });

  it("does not blend at the outer edge of the selector range", () => {
    // Past 1 the default biome is Desert's neighbour only if it differs.
    const blend = biomeBlendAt(ramp, ranges, "Desert", 16, 99, 0);
    expect(blend.secondary).toBeNull();
  });

  it("does not blend where the selector is flat", () => {
    const blend = biomeBlendAt(() => 0.001, ranges, "Plains", 16, 0, 0);
    expect(blend.secondary).toBeNull();
    expect(blend.borderDistance).toBeNull();
  });
});

describe("biome map borders", () => {
  it("fades the border by the transition distance and leaves the rest alone", async () => {
    const { biomeSelectorMapToImageData } = await import("@/utils/biomeSelectorPreview");
    class FakeImageData {
      constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
    }
    (globalThis as { ImageData?: unknown }).ImageData ??= FakeImageData;
    const width = 16;
    // The selector rises 0.02 per pixel; the border sits between pixels 7 and 8.
    const noiseValues = new Float32Array(width * width).map((_, i) => ((i % width) - 7.5) * 0.02);
    const map = {
      width,
      height: width,
      noiseValues,
      biomeIndices: new Int16Array(width * width).map((_, i) => (noiseValues[i]! < 0 ? 0 : 1)),
      biomeNames: ["Plains", "Desert"],
      blocksPerPixel: 4,
    };
    const hard = biomeSelectorMapToImageData(map, ranges, "Plains").data;
    const soft = biomeSelectorMapToImageData(map, ranges, "Plains", 16).data;
    const pixel = (data: Uint8ClampedArray, x: number) => [...data.slice(x * 4, x * 4 + 3)];
    expect(pixel(soft, 0)).toEqual(pixel(hard, 0));
    expect(pixel(soft, 15)).toEqual(pixel(hard, 15));
    expect(pixel(soft, 7)).not.toEqual(pixel(hard, 7));
    expect(pixel(soft, 8)).not.toEqual(pixel(hard, 8));
  });
});
