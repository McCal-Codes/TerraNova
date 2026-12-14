# Parity harnesses

Numeric ground truth taken from the real Hytale runtime, so "matches the game" is a
test result rather than a claim.

Everything here reads `HytaleServer.jar` from a local game install. The generated
fixtures are committed, so the test suite runs without the game.

## 1. Node parity — working

`Parity.java` + `generate.sh` → `src/utils/density/__tests__/fixtures/fbmParity.json`

Instantiates the real noise classes directly and samples them. Five sections:

| Section | Pins |
|---|---|
| `simplex2d` / `simplex3d` | raw `Simplex.noise` — gradients, permutation table, skew constants |
| `cases` | `SimplexNoiseField.valueAt` — seeded per-octave offsets, frequency/amplitude, normalizer |
| `cellCases` | `CellNoiseField` across all 7 `CellularReturnType`s |
| `defaults` | asset field defaults, **reflected** off freshly constructed asset objects |
| `seedBox` | `SeedBox` chain → the integer seed a node actually receives |

The layers are separate on purpose: a failure in `simplex2d` means the core is wrong,
a failure only in `cases` means the octave/seed layer is. Without the split, one masks
the other — which is exactly how the `mulberry32` bug survived.

Regenerate:

```bash
./tools/parity/generate.sh                 # default: macOS pre-release patchline
./tools/parity/generate.sh /path/to/HytaleServer.jar
```

Consumed by `fbmParity.test.ts`, `noiseDefaultsParity.test.ts`, `seedChain.test.ts`,
and `cellNoiseParity.test.ts` (skipped — see below).

### WhiteNoise

`WhiteNoiseParity.java` and `generate-whitenoise.sh` pin the WhiteNoise fixture
to the Hytale 0.8.1 release JAR. The 0.8.1 sample set records both the positional
hash and the density value at 1,080 points across five seeds.

### Last checked against an installed game

December 14, 2026, Windows, JDK 25, both installed patchlines:

| Patchline | Server version | fbm fixture (30,198 values) | WhiteNoise fixture (2,172 values) |
|---|---|---|---|
| release | 0.8.1 | every number identical | identical |
| pre-release | 0.8.0-pre.3 | every number identical | identical |

One non-numeric difference: both installed jars reflect the 3D simplex field as
`scaleXz`, while the committed fixture has `scaleXZ` (same value, 50). Regenerating
the fixture from these jars would make `noiseDefaultsParity.test.ts` read
`undefined`, so do not overwrite the committed fixture from them without updating
that test.

On Windows the scripts run under Git Bash; they pick the `;` classpath separator
themselves. Default jar path is still macOS, so pass the jar:
`%APPDATA%\Hytale\install\release\package\game\latest\Server\HytaleServer.jar`.

## 2. Whole-graph parity — blocked

`GraphParity.java` decodes real worldgen JSON with the game's **own codecs**, builds
the runtime `Density`, and samples it. That is a stronger check than section 1: it
pins codec field names and defaults, node wiring, seed derivation and evaluation order
for graphs taken verbatim from shipped assets, rather than one primitive at a time.

It compiles and the decode/build/evaluate APIs are all reachable. It is blocked one
step short of running:

```
DensityAsset.CODEC.decode(...)
  → UnknownIdException: No codec registered for 'Type': 'SimplexNoise2D'
```

The type registry is populated by `AssetManager`'s **static initialiser**, and that
transitively requires a live server:

1. `AssetManager.<clinit>` → `HytaleAssetStore.<clinit>`
2. → `Options.getOptionSet()` — fixed by calling `Options.parse(new String[0])`
3. → `HytaleServer.get().getEventBus()` — **null outside a booted server**

Standing up a real `HytaleServer` to decode a JSON file is out of proportion for a
test harness, so the work stopped here rather than growing a server bootstrap.

Two ways forward, in preference order:

1. **Use the existing JVM-golden path.** A `parity:jvm` script and
   `src/dev/jvmGoldenEval/` exist on another branch. That is the same idea, already
   solved, and this harness should be reconciled with it rather than duplicated.
2. **Bypass `AssetManager`.** Register the density types directly against
   `DensityAsset.CODEC.register(name, class, builderCodec)` for each
   `*DensityAsset`, skipping the asset-store machinery entirely. More code, but no
   server needed.

`graphs/` holds the graph set to sample once it runs: noise primitives, the canonical
`Sum(noise, CurveMapper over BaseHeight)` terrain stack, `Min`/`Max`/`Inverter`
carving, the `Mix` band gate, and a `YSampled`/`Scale`/`Slider`/`YOverride` chain.

```bash
javac -cp "$JAR" -d out2 GraphParity.java
java  -cp "$JAR:out2" com.hypixel.hytale.builtin.hytalegenerator.assets.density.GraphParity graphs "world-seed"
```

## 3. Whole-chunk parity against a saved world: working

Compares chunks the game actually generated with TerraNova's evaluator, block by
block, solid versus air. This is the check that covers the assembled graph, the
world seed and the base heights together.

```bash
python -m venv venv && venv/Scripts/python -m pip install hytale-region-parser
venv/Scripts/python -I tools/parity/dump_chunks.py "<copy of the world folder>" out 24
cp <pack>/Server/HytaleGenerator/Biomes/<Biome>.json out/biome.json
cp <pack>/Server/HytaleGenerator/WorldStructures/<Structure>.json out/worldStructure.json
TN_PARITY_DIR=out pnpm exec vitest run src/dev/__tests__/hytaleChunkParity.test.ts
```

The test is skipped unless `TN_PARITY_DIR` is set. It prints and writes
`out/parity-report.json`: percent of blocks matching, which side is wrong, the
game blocks found where the evaluator says air, and the lowest divergence. An
unseeded run is included as a control.

`worldStructure.json` is read for `ContentFields` base heights. Put the values
the game really used there (see the second finding below).

### Result (December 14, 2026, Hytale 0.8.1 release)

A throwaway single biome world (`Sum` of a 3 octave `SimplexNoise2D` and a
`CurveMapper` over `BaseHeight`, stone only, no props), 24 generated chunks:

| Seed key | Blocks compared | Mismatches | Match |
|---|---|---|---|
| world seed narrowed to 32 bits | 7,864,320 | 0 | 100% |
| world seed as its full decimal text | 7,864,320 | 217,604 | 97.23% |
| unseeded | 7,864,320 | 182,993 | 97.67% |

Three of those chunks are committed as
`src/utils/density/__tests__/fixtures/gameChunkParity.json` and checked by
`gameChunkParity.test.ts` on every run.

Two things this found:

1. **The game narrows the world seed to 32 bits.** The `Seed` in a world's
   config.json is 64 bit; the generator uses `(int) seed` and starts the SeedBox
   chain from that number's decimal text. `worldSeedKey` in
   `src/utils/density/javaRandom.ts` now does the same, so pasting a world's seed
   into the preview gives that world's terrain. Before, it gave a different one.
2. **0.8.1 ignores the old base height layout.** A world structure that declares
   base heights as `ContentFields: [{ Type: "BaseHeight", Name, Y }]` loads without
   error and every `BaseHeight` reads 0. The current layout is
   `Framework: [{ Type: "DecimalConstants", Entries: [{ Name, Value }] }]`, which
   is what TerraNova's export writes. The test world used the old layout by
   mistake, so its terrain sat at height 0 to 37 instead of 100 to 150.

How the test world was made: create a world in the game, enter a V2 instance
(the default world stores chunks in RocksDB, which the parser cannot read; V2
instances write region files), exit, put the pack in the save's `mods` folder,
enable it under `Mods` in the save's config.json (new packs start disabled, and a
missing world structure generates void), set the instance's
`WorldGen.WorldStructure`, rename its `chunks` folder, and load it again.

### Also verified

- **TerraNova's save reader is exact.** `tools/terranova-bridge` and
  `hytale-region-parser` were run on the same region file (119 chunks,
  38,993,920 blocks, 31 block names): solid versus air differed in 0 blocks, the
  heightmap in 0 of 121,856 columns, and block names mapped one to one.
- **The decode is checked against the game's own numbers.** Decoded block counts
  equal the counts stored in each section palette, or the dump stops.

### Not covered yet

One graph of three node types, one biome, no blending, no materials, no props, no
caves. Multi biome structures, material providers and prop placement have no
game comparison yet. Cell noise is still a known gap (below).

### Notes on hytale-region-parser 0.1.2

- MIT, pure Python, needs `bson` and `zstandard`; reads files only.
- Palette counts are signed 16 bit, so a section filled with one block (32,768)
  wraps. Do not sum `block_counts`; decode the indices (as `dump_chunks.py` does).
- It reads one byte palette keys. Sections with two byte keys (palette type 3)
  are skipped by `dump_chunks.py` and counted in its output.

## Known gap: cell noise

`cellNoiseParity.test.ts` is committed as `describe.skip`. Measured divergence is
~100% for every return type — `voronoiNoise.ts` is an independent Worley
implementation, not the FastNoiseLite path V2 uses. The fix recipe is in that file's
docstring. Its fixture-integrity checks are left active so the eventual fix has a
valid target.
