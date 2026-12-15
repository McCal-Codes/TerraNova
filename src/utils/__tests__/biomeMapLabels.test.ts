import { describe, expect, it } from "vitest";
import { biomeLabelAnchors, placeBiomeLabels, shortBiomeNames, BIOME_LABEL_HEIGHT } from "../biomeMapLabels";

/** A map from rows of digits; "." is a pixel no range claimed. */
function mapOf(rows: string[]) {
  const biomeIndices = Int16Array.from(rows.join("").split("").map((c) => (c === "." ? -1 : Number(c))));
  return { width: rows[0].length, height: rows.length, biomeIndices };
}
const labelOf = (index: number) => ({ number: index + 1, name: ["Mountains", "River", "Shore"][index] ?? "" });

describe("biomeLabelAnchors", () => {
  it("picks the middle of each biome's roomiest patch", () => {
    const anchors = biomeLabelAnchors(mapOf([
      "1000000",
      "0000000",
      "0011111",
      "0011111",
      "0011111",
      "0011111",
      "0011111",
    ]));
    const one = anchors.find((a) => a.index === 1)!;
    expect([one.x, one.y]).toEqual([4.5, 4.5]);
    expect(one.radius).toBe(2.5);
    expect([one.runCenter, one.runLength]).toEqual([4.5, 5]);
  });

  it("always lands on the biome itself, even when it bends round another", () => {
    const map = mapOf(["00000", "0...0", "0...0", "0...0", "00000"]);
    for (const a of biomeLabelAnchors(map)) {
      expect(map.biomeIndices[Math.floor(a.y) * 5 + Math.floor(a.x)]).toBe(a.index);
    }
    expect(biomeLabelAnchors(map).map((a) => a.index).sort()).toEqual([-1, 0]);
  });
});

describe("placeBiomeLabels", () => {
  const halves = biomeLabelAnchors(mapOf(Array(8).fill("00000011")));

  it("writes nothing when labels are off or the map has no size yet", () => {
    expect(placeBiomeLabels(halves, 8, 256, "off", labelOf)).toEqual([]);
    expect(placeBiomeLabels(halves, 8, 0, "numbers", labelOf)).toEqual([]);
  });

  it("uses a name where it fits and the number where it does not", () => {
    const texts = placeBiomeLabels(halves, 8, 128, "names", labelOf).map((l) => l.text);
    expect(texts).toEqual(["Mountains", "2"]);
  });

  it("leaves out a biome too thin for a label", () => {
    const thin = biomeLabelAnchors(mapOf(Array(64).fill("0".repeat(63) + "1")));
    expect(placeBiomeLabels(thin, 64, 256, "numbers", labelOf).map((l) => l.index)).toEqual([0]);
  });

  it("never puts one label on another, and keeps all of them on the map", () => {
    const checker = biomeLabelAnchors(mapOf(["012", "120", "201"]));
    for (const size of [40, 64, 256]) {
      const labels = placeBiomeLabels(checker, 3, size, "names", labelOf);
      for (const [i, a] of labels.entries()) {
        expect(a.x - a.width / 2).toBeGreaterThanOrEqual(0);
        expect(a.x + a.width / 2).toBeLessThanOrEqual(size);
        expect(a.y - BIOME_LABEL_HEIGHT / 2).toBeGreaterThanOrEqual(0);
        expect(a.y + BIOME_LABEL_HEIGHT / 2).toBeLessThanOrEqual(size);
        for (const b of labels.slice(i + 1)) {
          expect(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= BIOME_LABEL_HEIGHT).toBe(true);
        }
      }
    }
  });
});

describe("shortBiomeNames", () => {
  it("drops a first word several biomes share and keeps the rest", () => {
    expect(shortBiomeNames(["Taiga1_Mountains", "Taiga1_River", "Oceans", "Desert_Oasis_Edge"]))
      .toEqual(["Mountains", "River", "Oceans", "Desert Oasis Edge"]);
  });

  it("keeps the whole name when the same biome is listed twice", () => {
    expect(shortBiomeNames(["Taiga1_River", "Taiga1_River"])).toEqual(["Taiga1 River", "Taiga1 River"]);
  });
});
