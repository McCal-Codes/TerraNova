import { describe, it, expect } from "vitest";
import type { Node, Edge } from "@xyflow/react";
import { jsonToGraph } from "@/utils/jsonToGraph";
import {
  buildBiomeSelectorMap,
  biomeAtMapPixel,
  formatSharePercent,
  sampledBiomeShare,
} from "../biomeSelectorPreview";

function constantNode(id: string, value: number): Node {
  return {
    id,
    type: "Constant",
    position: { x: 0, y: 0 },
    data: { type: "Constant", fields: { Value: value }, label: "Constant" },
  };
}

describe("biomeSelectorPreview", () => {
  it("evaluates a selector that is an imported density", () => {
    const selector = jsonToGraph({ Type: "Imported", Name: "Region_Selector" }, 0, 0, "selector");
    const exported = jsonToGraph({ Type: "Constant", Value: 0.6 }, 0, 0, "export");
    const ranges = [
      { Biome: "Plains", Min: -1, Max: 0.3 },
      { Biome: "Mountains", Min: 0.3, Max: 1 },
    ];

    const unresolved = buildBiomeSelectorMap(selector.nodes, selector.edges, ranges, { resolution: 4 });
    expect(unresolved.biomeIndices[0]).toBe(0);

    const resolved = buildBiomeSelectorMap(selector.nodes, selector.edges, ranges, {
      resolution: 4,
      evalOptions: { externalDensityExports: { Region_Selector: exported } },
    });
    expect([...resolved.biomeIndices].every((index) => index === 1)).toBe(true);
  });

  it("maps constant selector to single biome index", () => {
    const nodes: Node[] = [constantNode("root", -0.5)];
    const edges: Edge[] = [];
    const ranges = [
      { Biome: "Plains", Min: -1, Max: -0.3 },
      { Biome: "Forest", Min: -0.3, Max: 0.3 },
      { Biome: "Mountains", Min: 0.3, Max: 1 },
    ];

    const map = buildBiomeSelectorMap(nodes, edges, ranges, {
      resolution: 8,
      rootNodeId: "root",
    });

    expect(map.biomeIndices.every((idx) => idx === 0)).toBe(true);

    const hit = biomeAtMapPixel(map, ranges, "Plains", 0, 0);
    expect(hit.biome).toBe("Plains");
    expect(hit.index).toBe(0);
  });
});

describe("sampledBiomeShare", () => {
  const ranges = [
    { Biome: "Plains", Min: -1, Max: -0.3 },
    { Biome: "Forest", Min: -0.3, Max: 0.3 },
  ];

  it("counts pixels per range, which is not the band width", () => {
    // Plains has the wider band (0.7 against 0.6) but covers a quarter of the map.
    const map = { biomeIndices: Int16Array.from([0, 1, 1, 1]) };
    expect(sampledBiomeShare(map, ranges, "Basic")).toEqual([
      { index: 0, biome: "Plains", share: 0.25, isFallback: false },
      { index: 1, biome: "Forest", share: 0.75, isFallback: false },
    ]);
  });

  it("reports unclaimed pixels as the fallback", () => {
    const map = { biomeIndices: Int16Array.from([0, -1, -1, 1]) };
    const shares = sampledBiomeShare(map, ranges, "Basic");
    expect(shares[2]).toEqual({ index: null, biome: "Basic", share: 0.5, isFallback: true });
    expect(shares.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1);
  });

  it("gives the fallback the whole view when a constant selector sits outside every band", () => {
    // The shipped region routers name only their own bands; everything else
    // falls through to Basic.
    const map = buildBiomeSelectorMap([constantNode("root", 0.9)], [], ranges, {
      resolution: 8,
      rootNodeId: "root",
      defaultBiome: "Basic",
    });
    const shares = sampledBiomeShare(map, ranges, "Basic");
    expect(shares.map((s) => s.share)).toEqual([0, 0, 1]);
    expect(shares[2].isFallback).toBe(true);
  });

  it("keeps a fallback entry even when no fallback biome is set", () => {
    const shares = sampledBiomeShare({ biomeIndices: Int16Array.from([-1]) }, ranges, "");
    expect(shares[2]).toMatchObject({ biome: "", share: 1, isFallback: true });
  });

  it("handles an empty map", () => {
    const shares = sampledBiomeShare({ biomeIndices: new Int16Array(0) }, ranges, "Basic");
    expect(shares.map((s) => s.share)).toEqual([0, 0]);
  });
});

describe("formatSharePercent", () => {
  it("does not round a sliver down to nothing or up to everything", () => {
    expect(formatSharePercent(0)).toBe("0%");
    expect(formatSharePercent(0.004)).toBe("<1%");
    expect(formatSharePercent(0.256)).toBe("26%");
    expect(formatSharePercent(0.996)).toBe(">99%");
    expect(formatSharePercent(1)).toBe("100%");
  });
});

describe("classifySelectorNoise", () => {
  it("applies moved ranges to the same samples", async () => {
    const { classifySelectorNoise } = await import("../biomeSelectorPreview");
    const noise = { resolution: 2, values: Float32Array.from([-0.9, -0.1, 0.1, 5]), blocksPerPixel: 4 };
    const at = (limit: number) =>
      [...classifySelectorNoise(noise, [{ Biome: "A", Min: -1, Max: limit }, { Biome: "B", Min: limit, Max: 1 }]).biomeIndices];
    expect(at(0)).toEqual([0, 0, 1, -1]);
    expect(at(-0.5)).toEqual([0, 1, 1, -1]);
  });
});
