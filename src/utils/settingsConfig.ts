import type { SettingsConfig } from "@/stores/editorStore";
import { BUFFER_CAPACITY_FACTOR, CONCURRENCY_OVERRIDE } from "@/schema/constraints";

/**
 * The name TerraNova used for the thread setting before. The game never read it
 * (its name is ConcurrencyOverride), so it is read on load and dropped on save.
 */
export const LEGACY_CONCURRENCY_KEY = "CustomConcurrency";

function readConcurrency(raw: Record<string, unknown>): number {
  const value = raw.ConcurrencyOverride ?? raw[LEGACY_CONCURRENCY_KEY];
  // The old name used -1 for "auto"; the game uses 0 and rejects anything below it.
  return typeof value === "number" && value > 0 ? value : CONCURRENCY_OVERRIDE.auto;
}

/** Reads a Settings file into the editor's settings, filling in what the file leaves out. */
export function readSettingsConfig(raw: Record<string, unknown>): SettingsConfig {
  return {
    ConcurrencyOverride: readConcurrency(raw),
    BufferCapacityFactor: (raw.BufferCapacityFactor as number) ?? BUFFER_CAPACITY_FACTOR.missing,
    TargetViewDistance: (raw.TargetViewDistance as number) ?? 1024,
    TargetPlayerCount: (raw.TargetPlayerCount as number) ?? 8,
    StatsCheckpoints: Array.isArray(raw.StatsCheckpoints) ? (raw.StatsCheckpoints as number[]) : [],
  };
}

/** Writes the editor's settings over the file as loaded, keeping keys TerraNova does not edit. */
export function writeSettingsConfig(
  settingsConfig: SettingsConfig,
  originalWrapper: Record<string, unknown>,
): Record<string, unknown> {
  const output: Record<string, unknown> = { ...originalWrapper };
  delete output[LEGACY_CONCURRENCY_KEY];
  output.ConcurrencyOverride = settingsConfig.ConcurrencyOverride;
  output.BufferCapacityFactor = settingsConfig.BufferCapacityFactor;
  output.TargetViewDistance = settingsConfig.TargetViewDistance;
  output.TargetPlayerCount = settingsConfig.TargetPlayerCount;
  output.StatsCheckpoints = settingsConfig.StatsCheckpoints;
  return output;
}
