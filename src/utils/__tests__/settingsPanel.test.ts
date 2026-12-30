import { describe, it, expect } from "vitest";
import { BUFFER_CAPACITY_FACTOR, FIELD_CONSTRAINTS } from "@/schema/constraints";
import {
  readSettingsConfig as loadSettingsConfig,
  writeSettingsConfig as saveSettingsConfig,
} from "@/utils/settingsConfig";

/**
 * Mirrors the isSettingsFile() detection logic from useTauriIO.ts.
 */
function isSettingsFile(content: Record<string, unknown>, filePath: string): boolean {
  if ("Type" in content) return false;
  const pathLower = filePath.toLowerCase();
  return (pathLower.endsWith("settings.json") && pathLower.includes("settings/")) &&
    ("ConcurrencyOverride" in content || "CustomConcurrency" in content || "BufferCapacityFactor" in content ||
     "TargetViewDistance" in content);
}

const SAMPLE_SETTINGS = {
  ConcurrencyOverride: 0,
  BufferCapacityFactor: 0.4,
  TargetViewDistance: 1024.0,
  TargetPlayerCount: 8.0,
  StatsCheckpoints: [],
};

describe("Settings detection", () => {
  it("identifies a Settings.json file correctly", () => {
    expect(isSettingsFile(SAMPLE_SETTINGS, "/pack/Settings/Settings.json")).toBe(true);
  });

  it("rejects a typed asset file", () => {
    const typed = { Type: "NoiseRange", ConcurrencyOverride: 0 };
    expect(isSettingsFile(typed, "/pack/Settings/Settings.json")).toBe(false);
  });

  it("rejects a biome file", () => {
    const biome = { Terrain: {}, Props: [], Name: "forest" };
    expect(isSettingsFile(biome, "/pack/Biomes/forest.json")).toBe(false);
  });

  it("rejects a file not in Settings/ directory", () => {
    expect(isSettingsFile(SAMPLE_SETTINGS, "/pack/Other/Settings.json")).toBe(false);
  });

  it("rejects a file not named Settings.json", () => {
    expect(isSettingsFile(SAMPLE_SETTINGS, "/pack/Settings/config.json")).toBe(false);
  });
});

describe("BufferCapacityFactor limits", () => {
  it("accepts the values the game's own Settings file has used", () => {
    const limit = FIELD_CONSTRAINTS.Settings.BufferCapacityFactor;
    // 0.15 ships with Hytale 0.8.3 and 0.9; 0.075 shipped before that.
    for (const shipped of [0.15, 0.075, BUFFER_CAPACITY_FACTOR.missing]) {
      expect(shipped).toBeGreaterThanOrEqual(limit.min as number);
      expect(shipped).toBeLessThanOrEqual(limit.max as number);
      // The slider can land on each of them exactly.
      expect(Math.abs(shipped / BUFFER_CAPACITY_FACTOR.step - Math.round(shipped / BUFFER_CAPACITY_FACTOR.step))).toBeLessThan(1e-9);
    }
  });
});

describe("Settings load", () => {
  it("loads all fields from raw JSON", () => {
    const config = loadSettingsConfig(SAMPLE_SETTINGS);
    expect(config.ConcurrencyOverride).toBe(0);
    expect(config.BufferCapacityFactor).toBe(0.4);
    expect(config.TargetViewDistance).toBe(1024.0);
    expect(config.TargetPlayerCount).toBe(8.0);
    expect(config.StatsCheckpoints).toEqual([]);
  });

  it("provides defaults for missing fields", () => {
    const config = loadSettingsConfig({});
    expect(config.ConcurrencyOverride).toBe(0);
    // The game uses 0.1 when a Settings file leaves BufferCapacityFactor out.
    expect(config.BufferCapacityFactor).toBe(0.1);
    expect(config.TargetViewDistance).toBe(1024);
    expect(config.TargetPlayerCount).toBe(8);
    expect(config.StatsCheckpoints).toEqual([]);
  });

  it("handles StatsCheckpoints with values", () => {
    const raw = { ...SAMPLE_SETTINGS, StatsCheckpoints: [64, 128, 256] };
    const config = loadSettingsConfig(raw);
    expect(config.StatsCheckpoints).toEqual([64, 128, 256]);
  });

  it("handles non-array StatsCheckpoints gracefully", () => {
    const raw = { ...SAMPLE_SETTINGS, StatsCheckpoints: "invalid" };
    const config = loadSettingsConfig(raw as Record<string, unknown>);
    expect(config.StatsCheckpoints).toEqual([]);
  });
});

describe("Settings save", () => {
  it("produces flat JSON output", () => {
    const config = loadSettingsConfig(SAMPLE_SETTINGS);
    const output = saveSettingsConfig(config, SAMPLE_SETTINGS);
    expect(output).toEqual(SAMPLE_SETTINGS);
  });

  it("preserves extra fields from originalWrapper", () => {
    const wrapper = { ...SAMPLE_SETTINGS, UnknownField: "preserved" };
    const config = loadSettingsConfig(wrapper);
    const output = saveSettingsConfig(config, wrapper);
    expect(output.UnknownField).toBe("preserved");
  });

  it("overwrites config values in output", () => {
    const config = loadSettingsConfig(SAMPLE_SETTINGS);
    config.ConcurrencyOverride = 4;
    config.TargetViewDistance = 512;
    const output = saveSettingsConfig(config, SAMPLE_SETTINGS);
    expect(output.ConcurrencyOverride).toBe(4);
    expect(output.TargetViewDistance).toBe(512);
  });
});

describe("Thread setting name", () => {
  it("reads the old CustomConcurrency name, and -1 becomes the game's auto value", () => {
    expect(loadSettingsConfig({ CustomConcurrency: -1 }).ConcurrencyOverride).toBe(0);
    expect(loadSettingsConfig({ CustomConcurrency: 6 }).ConcurrencyOverride).toBe(6);
  });

  it("prefers the game's name when a file has both", () => {
    expect(loadSettingsConfig({ ConcurrencyOverride: 2, CustomConcurrency: 6 }).ConcurrencyOverride).toBe(2);
  });

  it("saves under the game's name and drops the old one", () => {
    const old = { CustomConcurrency: 6, BufferCapacityFactor: 0.15, Extra: 1 };
    const saved = saveSettingsConfig(loadSettingsConfig(old), old);
    expect(saved.ConcurrencyOverride).toBe(6);
    expect("CustomConcurrency" in saved).toBe(false);
    expect(saved.Extra).toBe(1);
  });

  it("reads the game's own Settings file unchanged", () => {
    const shipped = { StatsCheckpoints: [], ConcurrencyOverride: 0, BufferCapacityFactor: 0.15, TargetViewDistance: 512, TargetPlayerCount: 3 };
    expect(saveSettingsConfig(loadSettingsConfig(shipped), shipped)).toEqual(shipped);
  });
});

describe("Settings config change", () => {
  it("updates a single field correctly", () => {
    const config = loadSettingsConfig(SAMPLE_SETTINGS);
    const updated = { ...config, ConcurrencyOverride: 8 };
    expect(updated.ConcurrencyOverride).toBe(8);
    expect(updated.BufferCapacityFactor).toBe(0.4);
  });

  it("updates StatsCheckpoints array", () => {
    const config = loadSettingsConfig(SAMPLE_SETTINGS);
    const updated = { ...config, StatsCheckpoints: [64, 128] };
    expect(updated.StatsCheckpoints).toEqual([64, 128]);
  });
});

describe("Settings round-trip", () => {
  it("load -> modify -> save -> reload preserves values", () => {
    const original = { ...SAMPLE_SETTINGS, ExtraField: true };

    // Load
    const config = loadSettingsConfig(original);

    // Modify
    config.ConcurrencyOverride = 4;
    config.TargetViewDistance = 512;
    config.StatsCheckpoints = [100, 200];

    // Save
    const saved = saveSettingsConfig(config, original);

    // Reload
    const reloaded = loadSettingsConfig(saved as Record<string, unknown>);
    expect(reloaded.ConcurrencyOverride).toBe(4);
    expect(reloaded.TargetViewDistance).toBe(512);
    expect(reloaded.StatsCheckpoints).toEqual([100, 200]);
    expect(reloaded.BufferCapacityFactor).toBe(0.4);
    expect(reloaded.TargetPlayerCount).toBe(8.0);

    // Extra fields preserved
    expect(saved.ExtraField).toBe(true);
  });
});
