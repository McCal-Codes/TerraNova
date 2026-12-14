import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compareChunkSolidity, type ChunkParityResult } from "@/utils/chunkParityDiff";
import { createEvaluationContext } from "@/utils/densityEvaluator";
import type { ChunkDataResponse } from "@/utils/ipc";
import { jsonToGraph } from "@/utils/jsonToGraph";

/**
 * Whole-chunk parity against chunks the real game generated.
 *
 * Skipped unless TN_PARITY_DIR points at a folder produced by
 * tools/parity/dump_chunks.py (see tools/parity/README.md, section 3):
 *
 *   biome.json            the biome asset the world used (Terrain.Density is evaluated)
 *   worldStructure.json   the world structure asset (ContentFields give BaseHeight values)
 *   seed.txt              the world's Seed from its config.json
 *   chunks/*.json         one dumped chunk each: ChunkDataResponse plus `names` (id -> block name)
 *
 * Only solid versus air is compared. Blocks the terrain density does not place
 * (fluids, plants, props) are listed by name in the report instead of being
 * guessed at; TN_PARITY_IGNORE is a comma separated list of name prefixes to
 * count as air.
 */

// The repo's Node type shim does not declare `env`, so read it through a narrow cast.
const env = (process as unknown as { env: Record<string, string | undefined> }).env;
const dir = env.TN_PARITY_DIR;
const ignorePrefixes: string[] = (env.TN_PARITY_IGNORE ?? "")
  .split(",")
  .map((s: string) => s.trim())
  .filter(Boolean);

interface DumpedChunk extends ChunkDataResponse {
  names: Record<string, string>;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function contentFieldsOf(worldStructure: { ContentFields?: Array<{ Type: string; Name: string; Y: number }> }) {
  const out: Record<string, number> = {};
  for (const field of worldStructure.ContentFields ?? []) {
    if (field.Type === "BaseHeight") out[field.Name] = field.Y;
  }
  return out;
}

describe.skipIf(!dir)("Hytale chunk parity (local game data)", () => {
  it("reports how many blocks match for each world seed spelling", () => {
    const root = dir!;
    const biome = readJson<{ Terrain: { Density: Record<string, unknown> } }>(join(root, "biome.json"));
    const contentFields = contentFieldsOf(readJson(join(root, "worldStructure.json")));
    const seed = readFileSync(join(root, "seed.txt"), "utf8").trim();
    const chunkDir = join(root, "chunks");
    const files = existsSync(chunkDir) ? readdirSync(chunkDir).filter((f) => f.endsWith(".json")) : [];
    expect(files.length).toBeGreaterThan(0);

    const { nodes, edges } = jsonToGraph(biome.Terrain.Density as never);
    // The game's long seed reaches the SeedBox chain as a string; which spelling
    // it uses is part of what this measures, so every candidate is reported.
    const seedCandidates = [...new Set([seed, "", String(Number(seed) | 0)])];

    const report: Array<Record<string, unknown>> = [];
    for (const worldSeed of seedCandidates) {
      const ctx = createEvaluationContext(nodes, edges, undefined, { contentFields, worldSeed });
      expect(ctx).not.toBeNull();
      let total = 0;
      let mismatches = 0;
      let extraSolid = 0;
      let extraAir = 0;
      const missedByName: Record<string, number> = {};
      const perChunk: ChunkParityResult[] = [];
      for (const file of files) {
        const chunk = readJson<DumpedChunk>(join(chunkDir, file));
        const ignored = new Set(
          Object.entries(chunk.names)
            .filter(([, name]) => ignorePrefixes.some((p) => name.startsWith(p)))
            .map(([id]) => Number(id)),
        );
        const terrainOnly: ChunkDataResponse = {
          ...chunk,
          blocks: chunk.blocks.map((id) => (ignored.has(id) ? 0 : id)),
        };
        const result = compareChunkSolidity(terrainOnly, (x, y, z) => ctx!.evaluate(ctx!.rootId, x, y, z));
        expect(result.comparable, result.reason).toBe(true);
        perChunk.push(result);
        total += result.totalVoxels;
        mismatches += result.mismatches;
        extraSolid += result.extraSolid;
        extraAir += result.extraAir;

        // Which game blocks sit where the evaluator says air.
        const yRange = Math.max(1, chunk.yMax - chunk.yMin);
        for (let lz = 0; lz < chunk.sizeZ; lz++) {
          for (let lx = 0; lx < chunk.sizeX; lx++) {
            for (let y = chunk.yMin; y < chunk.yMax; y++) {
              const id = terrainOnly.blocks[(lz * chunk.sizeX + lx) * yRange + (y - chunk.yMin)];
              if (id === 0) continue;
              const density = ctx!.evaluate(ctx!.rootId, chunk.chunkX * chunk.sizeX + lx, y, chunk.chunkZ * chunk.sizeZ + lz);
              if (density > 0) continue;
              const name = chunk.names[String(id)] ?? `id ${id}`;
              missedByName[name] = (missedByName[name] ?? 0) + 1;
            }
          }
        }
      }
      report.push({
        worldSeed,
        chunks: files.length,
        totalVoxels: total,
        mismatches,
        matchPercent: total ? Number((100 * (1 - mismatches / total)).toFixed(4)) : 0,
        solidHereAirInGame: extraSolid,
        airHereSolidInGame: extraAir,
        gameBlocksWhereEvaluatorSaysAir: missedByName,
        firstDivergence: perChunk.find((r) => r.firstDivergence)?.firstDivergence,
      });
    }

    const text = JSON.stringify({ contentFields, ignorePrefixes, report }, null, 2);
    writeFileSync(join(root, "parity-report.json"), text);
    console.log(text);
  }, 600_000);
});
