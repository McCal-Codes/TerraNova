import { describe, it, expect } from "vitest";
import { analyzeNoiseRange, biomeRangeExportWarnings } from "../biomeRangeDiagnostics";

describe("legacy base height warning", () => {
  const code = "world-structure-legacy-base-heights";
  const run = (worldStructure: Record<string, unknown>) =>
    analyzeNoiseRange({ biomeRanges: [], noiseRangeConfig: null, worldStructure }).filter((d) => d.code === code);

  it("warns when base heights exist only in the list the game ignores", () => {
    const diags = run({ ContentFields: [{ Type: "BaseHeight", Name: "Base", Y: 100 }], Framework: {} });
    expect(diags).toHaveLength(1);
    expect(diags[0]?.severity).toBe("warning");
    expect(diags[0]?.message).toContain("Base");
  });

  it("names only the heights Framework does not define", () => {
    const diags = run({
      ContentFields: [
        { Name: "Base", Y: 100 },
        { Name: "Water", Y: 90 },
      ],
      Framework: [{ Type: "DecimalConstants", Entries: [{ Name: "Base", Value: 100 }] }],
    });
    expect(diags[0]?.meta).toEqual({ names: ["Water"] });
  });

  it("stays quiet for the current layout and for a file with no base heights", () => {
    expect(run({ Framework: [{ Type: "DecimalConstants", Entries: [{ Name: "Base", Value: 100 }] }] })).toHaveLength(0);
    expect(run({ Framework: [] })).toHaveLength(0);
  });
});

describe("biomeRangeDiagnostics", () => {
  it("reports empty ranges as error", () => {
    const diags = analyzeNoiseRange({
      biomeRanges: [],
      noiseRangeConfig: null,
    });
    expect(diags.some((d) => d.code === "biome-range-empty")).toBe(true);
  });

  it("does not report gap or default warnings when ranges are empty", () => {
    const diags = analyzeNoiseRange({
      biomeRanges: [],
      noiseRangeConfig: {
        DefaultBiome: "MyBiome",
        DefaultTransitionDistance: 32,
        MaxBiomeEdgeDistance: 48,
      },
    });
    expect(diags).toHaveLength(1);
    expect(diags[0].code).toBe("biome-range-empty");
  });

  it("reports gap warnings for partial coverage", () => {
    const diags = analyzeNoiseRange({
      biomeRanges: [{ Biome: "Mid", Min: -0.25, Max: 0.25 }],
      noiseRangeConfig: {
        DefaultBiome: "Mid",
        DefaultTransitionDistance: 32,
        MaxBiomeEdgeDistance: 48,
      },
    });
    expect(diags.some((d) => d.code === "biome-range-gap")).toBe(true);
  });

  it("export warnings include errors and warnings only", () => {
    const warnings = biomeRangeExportWarnings([], null);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.some((w) => w.includes("no biome ranges"))).toBe(true);
  });
});
