import { describe, it, expect } from "vitest";
import { describeWorldDataSource } from "../worldDataSource";

describe("describeWorldDataSource", () => {
  it("returns nothing when the source is unknown", () => {
    expect(describeWorldDataSource(null)).toBeNull();
    expect(describeWorldDataSource(undefined)).toBeNull();
  });

  it("only calls a fully saved view 'from save'", () => {
    expect(describeWorldDataSource("save")?.fromSave).toBe(true);
    expect(describeWorldDataSource("mixed")?.fromSave).toBe(false);
    expect(describeWorldDataSource("synthetic")?.fromSave).toBe(false);
  });

  it("names synthetic terrain in both the badge and the detail", () => {
    for (const source of ["mixed", "synthetic"] as const) {
      const info = describeWorldDataSource(source)!;
      expect(info.short.toLowerCase()).toContain("synthetic");
      expect(info.detail).toContain("synthetic");
    }
  });
});
