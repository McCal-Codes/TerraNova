import { biomeBlendAt } from "@/utils/biomeBlend";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectCaveGraphBands, type CaveGraphBand } from "@/utils/caveGraphBands";
import { collectGraphGeneratorNames, prepareGraphGenerator } from "@/utils/graphGeneratorPrepare";
import { createEvaluationContext, type EvaluationContext } from "@/utils/densityEvaluator";
import type { ChunkDataResponse } from "@/utils/ipc";
import { jsonToGraph } from "@/utils/jsonToGraph";
import { parseContentFieldsFromWorldStructure } from "@/utils/terrainPreviewLevel";
import { SOLID_THRESHOLD } from "@/utils/voxelExtractor";
import { buildHytaleTerrainSetup } from "../hytalePreviewSmokeLoader";

/**
 * Whole-chunk parity against chunks the real game generated.
 *
 * Skipped unless TN_PARITY_DIR points at a folder produced by
 * tools/parity/dump_chunks.py (see tools/parity/README.md, section 3):
 *
 *   worldStructure.json   the world structure asset the world used
 *   biomes/<Name>.json    each biome it names (or biome.json for a single biome world)
 *   seed.txt              the world's Seed from its config.json
 *   chunks/*.json         one dumped chunk each: ChunkDataResponse plus `names` (id -> block name)
 *
 * Only solid versus air is compared, column by column, each column against the
 * terrain density of the biome the world structure picks there. Columns near a
 * biome border are reported apart ("blend"), by distance to the border, because
 * the game mixes neighbouring biomes there and this harness does not: those
 * numbers measure the size of the blend, not an evaluator bug.
 *
 * TN_PARITY_IGNORE is a comma separated list of block name prefixes to count as air.
 *
 * TN_PARITY_ASSETS may point at an extracted copy of the game's assets (the
 * folder that holds Server/HytaleGenerator). Biomes not found in the parity
 * folder are then loaded from it, with the shared density files they import, so
 * the game's own biomes and Debug world structures can be compared.
 */

// The repo's Node type shim does not declare `env`, so read it through a narrow cast.
const env = (process as unknown as { env: Record<string, string | undefined> }).env;
const dir = env.TN_PARITY_DIR;
const assetsRoot = env.TN_PARITY_ASSETS;
/** Set to 1 to carve approximate caves from the game's graph generators. */
const carveCaves = env.TN_PARITY_CAVES === "1";
const chunkStride = Math.max(1, Math.floor(Number(env.TN_PARITY_EVERY ?? "1")) || 1);
const ignorePrefixes: string[] = (env.TN_PARITY_IGNORE ?? "")
  .split(",")
  .map((s: string) => s.trim())
  .filter(Boolean);

interface DumpedChunk extends ChunkDataResponse {
  names: Record<string, string>;
}

interface BiomeRange {
  Biome: string;
  Min: number;
  Max: number;
}

interface WorldStructure extends Record<string, unknown> {
  Biomes?: BiomeRange[];
  DefaultBiome: string;
  DefaultTransitionDistance?: number;
  MaxBiomeEdgeDistance?: number;
  Density?: Record<string, unknown>;
}

interface Bucket {
  columns: number;
  voxels: number;
  mismatches: number;
  solidHereAirInGame: number;
  airHereSolidInGame: number;
  surfaceExact: number;
  surfaceAbsDiffSum: number;
  surfaceMaxDiff: number;
  worst?: { x: number; z: number; gameTop: number; localTop: number };
}

function emptyBucket(): Bucket {
  return {
    columns: 0,
    voxels: 0,
    mismatches: 0,
    solidHereAirInGame: 0,
    airHereSolidInGame: 0,
    surfaceExact: 0,
    surfaceAbsDiffSum: 0,
    surfaceMaxDiff: 0,
  };
}

function summarize(bucket: Bucket) {
  return {
    columns: bucket.columns,
    voxels: bucket.voxels,
    mismatches: bucket.mismatches,
    matchPercent: bucket.voxels ? Number((100 * (1 - bucket.mismatches / bucket.voxels)).toFixed(4)) : null,
    solidHereAirInGame: bucket.solidHereAirInGame,
    airHereSolidInGame: bucket.airHereSolidInGame,
    surfaceExactPercent: bucket.columns ? Number(((100 * bucket.surfaceExact) / bucket.columns).toFixed(2)) : null,
    surfaceMeanAbsDiff: bucket.columns ? Number((bucket.surfaceAbsDiffSum / bucket.columns).toFixed(3)) : null,
    surfaceMaxDiff: bucket.surfaceMaxDiff,
    worstColumn: bucket.worst,
  };
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function contextFor(
  density: Record<string, unknown>,
  options: { contentFields: Record<string, number>; worldSeed: string },
): EvaluationContext {
  const { nodes, edges } = jsonToGraph(density as never);
  const ctx = createEvaluationContext(nodes, edges, undefined, options);
  expect(ctx).not.toBeNull();
  return ctx as EvaluationContext;
}

function findFile(folder: string, fileName: string): string | null {
  if (!existsSync(folder)) return null;
  for (const entry of readdirSync(folder)) {
    const full = join(folder, entry);
    if (statSync(full).isDirectory()) {
      const nested = findFile(full, fileName);
      if (nested) return nested;
    } else if (entry === fileName) {
      return full;
    }
  }
  return null;
}

describe.skipIf(!dir)("Hytale chunk parity (local game data)", () => {
  it("reports how many blocks match, per biome and in blend zones", () => {
    const root = dir!;
    const ws = readJson<WorldStructure>(join(root, "worldStructure.json"));
    const contentFields = parseContentFieldsFromWorldStructure(ws);
    const worldSeed = readFileSync(join(root, "seed.txt"), "utf8").trim();
    const chunkDir = join(root, "chunks");
    const allFiles = existsSync(chunkDir) ? readdirSync(chunkDir).filter((f: string) => f.endsWith(".json")) : [];
    // TN_PARITY_EVERY=N scores every Nth chunk, for a quick run on a large dump.
    const files = allFiles.filter((_: string, i: number) => i % chunkStride === 0);
    expect(files.length).toBeGreaterThan(0);

    const ranges = ws.Biomes ?? [];
    const biomeNames = [...new Set([ws.DefaultBiome, ...ranges.map((r) => r.Biome)])];
    const terrain = new Map<string, EvaluationContext>();
    const unresolvedImports: Record<string, string[]> = {};
    // Cave bands read from each biome's graph, and how much of the "solid here,
    // air in game" difference (what uncarved caves look like) falls inside them.
    const caveBands = new Map<string, CaveGraphBand[]>();
    const caveCheck: Record<string, { insideBand: number; outsideBand: number }> = {};
    for (const name of biomeNames) {
      const multi = join(root, "biomes", `${name}.json`);
      const single = join(root, "biome.json");
      const local = existsSync(multi) ? multi : existsSync(single) ? single : null;
      if (local) {
        const biome = readJson<{ Terrain: { Density: Record<string, unknown> } }>(local);
        terrain.set(name, contextFor(biome.Terrain.Density, { contentFields, worldSeed }));
        continue;
      }
      expect(assetsRoot, `biome ${name} is not in the parity folder and TN_PARITY_ASSETS is not set`).toBeTruthy();
      const biomesDir = join(assetsRoot!, "Server", "HytaleGenerator", "Biomes");
      const found = findFile(biomesDir, `${name}.json`);
      expect(found, `biome ${name} not found under ${biomesDir}`).toBeTruthy();
      const setup = buildHytaleTerrainSetup(readJson(found!), assetsRoot!, found!);
      const graphGenerators: Record<string, unknown> = {};
      if (carveCaves) {
        const allNodes = [setup.nodes, ...Object.values(setup.externalDensityExports).map((graph) => graph.nodes)].flat();
        for (const generatorName of collectGraphGeneratorNames(allNodes)) {
          const file = join(assetsRoot!, "Server", "HytaleGenerator", "GraphGenerators", `${generatorName}.json`);
          if (existsSync(file)) graphGenerators[generatorName] = prepareGraphGenerator(readJson(file));
        }
      }
      const ctx = createEvaluationContext(setup.nodes, setup.edges, setup.outputNodeId ?? undefined, {
        contentFields,
        worldSeed,
        externalDensityExports: setup.externalDensityExports,
        ...(carveCaves ? { graphGenerators } : {}),
      });
      expect(ctx).not.toBeNull();
      terrain.set(name, ctx as EvaluationContext);
      const bands = detectCaveGraphBands(setup.nodes, setup.edges, contentFields).filter((band) => band.minY !== null);
      if (bands.length > 0) {
        caveBands.set(name, bands);
        caveCheck[name] = { insideBand: 0, outsideBand: 0 };
      }
      const missing = setup.importNames.filter((importName) => !(importName in setup.externalDensityExports));
      if (missing.length > 0) unresolvedImports[name] = missing;
    }

    const selector = ranges.length > 0 && ws.Density ? contextFor(ws.Density, { contentFields, worldSeed }) : null;
    const biomeCache = new Map<string, string>();
    const biomeAt = (x: number, z: number): string => {
      if (!selector) return ws.DefaultBiome;
      const key = `${x},${z}`;
      let name = biomeCache.get(key);
      if (name === undefined) {
        const value = selector.evaluate(selector.rootId, x, 0, z);
        name = ranges.find((r) => value >= r.Min && value < r.Max)?.Biome ?? ws.DefaultBiome;
        biomeCache.set(key, name);
      }
      return name;
    };

    // A column counts as inside one biome when a lattice around it, out to the
    // structure's blend reach, is all that biome.
    const reach = (ws.DefaultTransitionDistance ?? 0) + (ws.MaxBiomeEdgeDistance ?? 0);
    const step = 8;
    const snap = (v: number) => Math.round(v / step) * step;
    /** Distance (lattice, Chebyshev) to the nearest other biome, or null when none is within reach. */
    const borderDistance = (x: number, z: number, name: string): number | null => {
      if (!selector) return null;
      for (let ring = step; ring <= reach; ring += step) {
        for (let d = -ring; d <= ring; d += step) {
          if (
            biomeAt(snap(x + d), snap(z - ring)) !== name ||
            biomeAt(snap(x + d), snap(z + ring)) !== name ||
            biomeAt(snap(x - ring), snap(z + d)) !== name ||
            biomeAt(snap(x + ring), snap(z + d)) !== name
          ) {
            return ring;
          }
        }
      }
      return null;
    };
    const bucketFor = (x: number, z: number, name: string): string => {
      const distance = borderDistance(x, z, name);
      if (distance === null) return name;
      const band = distance <= 8 ? "0 to 8" : distance <= 16 ? "9 to 16" : distance <= 32 ? "17 to 32" : "over 32";
      return `blend (border ${band} blocks away)`;
    };

    const buckets = new Map<string, Bucket>();
    const bucket = (key: string): Bucket => {
      let b = buckets.get(key);
      if (!b) {
        b = emptyBucket();
        buckets.set(key, b);
      }
      return b;
    };
    const blocksSeen: Record<string, number> = {};
    // Columns the blend rule reaches, scored with and without it.
    const borderPlain = emptyBucket();
    const borderBlended = emptyBucket();
    const transitionDistance = ws.DefaultTransitionDistance ?? 0;
    const selectorAt = selector ? (sx: number, sz: number) => selector.evaluate(selector.rootId, sx, 0, sz) : null;

    for (const file of files) {
      const chunk = readJson<DumpedChunk>(join(chunkDir, file));
      expect(chunk.dataSource).toBe("save");
      const yRange = Math.max(1, chunk.yMax - chunk.yMin);
      expect(chunk.blocks.length).toBe(chunk.sizeX * chunk.sizeZ * yRange);
      const air = new Set<number>([0]);
      for (const [id, name] of Object.entries(chunk.names)) {
        if (ignorePrefixes.some((p) => name.startsWith(p))) air.add(Number(id));
      }

      for (let lz = 0; lz < chunk.sizeZ; lz++) {
        for (let lx = 0; lx < chunk.sizeX; lx++) {
          const x = chunk.chunkX * chunk.sizeX + lx;
          const z = chunk.chunkZ * chunk.sizeZ + lz;
          const name = biomeAt(x, z);
          const ctx = terrain.get(name)!;
          const b = bucket(bucketFor(x, z, name));
          const blend = selectorAt
            ? biomeBlendAt(selectorAt, ranges, ws.DefaultBiome, transitionDistance, x, z)
            : null;
          const neighbor = blend?.secondary ? terrain.get(blend.secondary) : undefined;
          let blendedTop = -1;
          const bands = caveBands.get(name);
          const check = caveCheck[name];
          const base = (lz * chunk.sizeX + lx) * yRange;
          let gameTop = -1;
          let localTop = -1;
          for (let y = chunk.yMin; y < chunk.yMax; y++) {
            const id = chunk.blocks[base + (y - chunk.yMin)];
            const gameSolid = !air.has(id);
            const localDensity = ctx.evaluate(ctx.rootId, x, y, z);
            const localSolid = localDensity > SOLID_THRESHOLD;
            if (neighbor && blend) {
              const w = blend.secondaryWeight;
              const blendedSolid =
                (1 - w) * localDensity + w * neighbor.evaluate(neighbor.rootId, x, y, z) > SOLID_THRESHOLD;
              if (blendedSolid) blendedTop = y;
              borderPlain.voxels++;
              borderBlended.voxels++;
              if (gameSolid !== localSolid) borderPlain.mismatches++;
              if (gameSolid !== blendedSolid) borderBlended.mismatches++;
            }
            if (gameSolid) {
              gameTop = y;
              const blockName = chunk.names[String(id)] ?? `id ${id}`;
              blocksSeen[blockName] = (blocksSeen[blockName] ?? 0) + 1;
            }
            if (localSolid) localTop = y;
            b.voxels++;
            if (gameSolid !== localSolid) {
              b.mismatches++;
              if (localSolid) {
                b.solidHereAirInGame++;
                if (bands && check) {
                  if (bands.some((band) => y >= band.minY! && y <= band.maxY!)) check.insideBand++;
                  else check.outsideBand++;
                }
              } else {
                b.airHereSolidInGame++;
              }
            }
          }
          b.columns++;
          if (neighbor) {
            for (const [target, top] of [[borderPlain, localTop], [borderBlended, blendedTop]] as const) {
              const d = Math.abs(gameTop - top);
              target.columns++;
              if (d === 0) target.surfaceExact++;
              target.surfaceAbsDiffSum += d;
              target.surfaceMaxDiff = Math.max(target.surfaceMaxDiff, d);
            }
          }
          const diff = Math.abs(gameTop - localTop);
          if (diff === 0) b.surfaceExact++;
          b.surfaceAbsDiffSum += diff;
          if (diff > b.surfaceMaxDiff) {
            b.surfaceMaxDiff = diff;
            b.worst = { x, z, gameTop, localTop };
          }
        }
      }
    }

    const interior = emptyBucket();
    for (const [key, b] of buckets) {
      if (key.startsWith("blend")) continue;
      interior.columns += b.columns;
      interior.voxels += b.voxels;
      interior.mismatches += b.mismatches;
      interior.solidHereAirInGame += b.solidHereAirInGame;
      interior.airHereSolidInGame += b.airHereSolidInGame;
      interior.surfaceExact += b.surfaceExact;
      interior.surfaceAbsDiffSum += b.surfaceAbsDiffSum;
      interior.surfaceMaxDiff = Math.max(interior.surfaceMaxDiff, b.surfaceMaxDiff);
    }

    const report = {
      worldSeed,
      contentFields,
      ignorePrefixes,
      chunks: files.length,
      blendReachBlocks: reach,
      insideOneBiome: summarize(interior),
      nearBorderWithoutBlend: summarize(borderPlain),
      nearBorderWithBlend: summarize(borderBlended),
      byBiome: Object.fromEntries([...buckets].map(([key, b]) => [key, summarize(b)])),
      importedDensitiesNotFound: unresolvedImports,
      caveBands: Object.fromEntries(
        [...caveBands].map(([name, bands]) => [
          name,
          bands.map((band) => ({ generator: band.generator, minY: band.minY, maxY: band.maxY })),
        ]),
      ),
      solidHereAirInGameByCaveBand: caveCheck,
      gameBlocks: blocksSeen,
    };
    const text = JSON.stringify(report, null, 2);
    writeFileSync(join(root, "parity-report.json"), text);
    console.log(text);
  }, 900_000);
});
