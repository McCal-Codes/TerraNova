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

`worldStructure.json` is read for base heights: `Framework` DecimalConstants
first, then legacy `ContentFields`. Put the values the game really used there
(see the second finding below).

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

### The game's own biomes (Debug instances)

The game ships `WorldStructures/Debug/Debug_<Biome>.json`: one real biome each,
no blending, Base 100. A world's Debug instances are therefore ready made
comparisons for the shipped biomes. Extract `Server/HytaleGenerator` from the
game's `Assets.zip` (everything but `Assignments`), copy the instance's world
structure next to the dump as `worldStructure.json`, and point the harness at
the extracted assets so it loads the biome and the shared densities it imports:

```bash
TN_PARITY_DIR=<out dir> TN_PARITY_ASSETS=<folder holding Server/> \
  TN_PARITY_IGNORE="Plant_,Wood_,Water,Fluid" \
  pnpm exec vitest run src/dev/__tests__/hytaleChunkParity.test.ts
```

Result (December 14, 2026, Hytale 0.8.1, 8 to 12 chunks each, plants, wood and
fluids counted as air):

| Instance | Biome | Blocks matching | Solid here, air in game | Air here, solid in game | Mean surface difference |
| --- | --- | ---: | ---: | ---: | ---: |
| Debug_Kweebec | Kweebec | 94.23% | 144,650 | 82,363 | 7.7 |
| Debug_Runic_Glade | Runic_Glade | 95.60% | 111,950 | 3,310 | 6.8 |
| Debug_Trork | Drifting_Plains_Trork | 94.75% | 91,323 | 46,388 | 6.2 |
| Debug_Gum_Bushlands | Badlands_Gum_Bushlands | 93.73% | 79,860 | 84,494 | 10.3 |
| Debug_Windcarved_Gorges | Windcarved_Gorges | 89.05% | 263,775 | 23,362 | 27.8 |
| Debug_Stonecrest_Star_Reach_Heights | Stonecrest_Star_Reach_Heights | 72.17% | 405,259 | 324,225 | 106.5 |

None is exact, and none should be read as a pass. What these runs found:

- **`Graph` had no evaluator.** The node (39 uses in the shipped biomes: caves,
  arches, roots, villages) read 0 and, inside a `Min`, removed the terrain above
  it: Kweebec matched 75.98% with the surface 88 blocks low. It now reads its
  `BackgroundValue` (94.23%). The graph content itself is not evaluated, which
  is most of the remaining "solid here, air in game" count.
- **Imports resolve across all assets, and transitively.** Shared densities sit
  in subfolders (`Density/Base_Simplex`, `Density/Maps`) and are also exported
  from inside biome files; an imported density may import others. The dev loader
  (`src/dev/hytalePreviewSmokeLoader.ts`) looked only at the top of `Density/`
  and one level deep, so seven of Kweebec's imports were missing.
- **The surface number includes props.** Furniture, leaf litter and similar
  blocks sit on the terrain and are not in `TN_PARITY_IGNORE` above, so the
  surface difference overstates the terrain error. The block counts do not.

Open, in rough order of size:

- **Stonecrest_Star_Reach_Heights** fails on its tall plateaus (game tops at 205
  to 297, preview solid only below about 110). Every node type it uses has a
  handler. A probe traced the gap to `StarReach_BaseNoise2`, whose large term is
  `Abs(Slider(Base-Simplex-384))` with a (150, 150) shift; changing Slider shift
  signs in memory moved a sampled match from 72.7% to 83.6%, with mixed best
  signs per Slider. So the `Slider` offset rule (`handlers/transforms.ts`) is
  suspect, and there is likely a second cause. Not fixed.
- **`DistanceToBiomeEdge`** returns the distance to a fixed 64 block box. In a
  single biome world the real distance is large, so the preview sinks terrain in
  a stripe near x or z = 64. Seen in the Stonecrest probe; not the main error.
- **`SeedOverride`.** Debug_Gum_Bushlands and the game's Test_Features instance
  set `"SeedOverride": "a"` in `WorldGen`. Using `a` as the seed text in place
  of the numeric `Seed` raised Gum Bushlands from 93.73% to 95.07% and cut the
  mean surface difference from 10.3 to 6.9, so the override text is very likely
  the generator's root key. The table row above is the numeric seed run.
- **Biome blending.** Measured on the five-colour tint world
  (`DefaultTransitionDistance` 16): the neighbouring biome's share is about
  0.48 on the border and falls in a straight line to nothing 8 blocks in, for
  the tint (mixed by squared colour) and for the surface height alike. The rule
  lives in `src/utils/biomeBlend.ts`. The report scores the columns it reaches
  twice, as `nearBorderWithoutBlend` and `nearBorderWithBlend`: on every 8th
  chunk of that world (16,762 columns) the block match goes from 96.51% to
  99.26% and the mean surface difference from 11.2 blocks to 2.3. Only a
  transition distance of 16 has been measured, and what
  `MaxBiomeEdgeDistance` adds is not known. `TN_PARITY_EVERY=N` scores every
  Nth chunk for a quick run.
- **Biome map nodes.** Read from `HytaleServer.jar` with `javap -p -c`, not
  measured in a world: `Selector` takes inputs [then, else, condition] and
  returns input 0 when input 2 is not exactly 0; the comparison nodes return 1
  or 0; `PositionsCellNoise` asks its position provider for every position
  within `MaxDistance`, keeps the two closest, and `CellValue` evaluates its
  density at the closest one. `TriangularGrid2d` puts columns `sqrt(0.75)`
  apart with even columns shifted half a step along Z; `Offset` and `Scaler`
  apply inside out. `Jitter2d` seeds a `FastRandom` with `RngField.get` of the
  position and moves it by `magnitude * sqrt(nextDouble())` at angle
  `nextDouble() * 2 pi`. The port is `src/utils/density/gamePositions.ts`.
  `Jitter3d`, `Clusters`, `FieldFunction` and imported position lists are not
  ported, and the resulting map has not been compared with a generated world.
- **Caves.** For the tables here the `Graph` content is not evaluated (see `Graph` above).
  Set `TN_PARITY_CAVES=1` to carve the app's approximate network
  (`src/utils/density/caveGraph.ts`). On Debug_Kweebec that removes about
  117,000 blocks where the game's caves account for at most 144,650 ("solid
  here, air in game", all of it inside the detected depth band of 10 to 130),
  and 39% of the carved blocks are air in the game. The total block match goes
  down slightly (differing blocks 227,013 to 253,423), as expected for a
  network that has the game's scale but not its layout. Skipped by the engine:
  Spawner, Move, Weighted, Splitter and edge selectors, and generators written
  inline on the node. The
  shipped cave pattern is `Min(terrain, YSampled(Mix(1, Graph, band curve)))`
  with the band mostly 90 below to 30 above Base. Tunnels are graph nodes on a
  15 to 30 block jittered grid joined by nearest-neighbour edges, carved by a
  content density of `DistanceToGraphEdge` plus noise (about 4 to 10 blocks
  wide). Connection rules, seeds and the Transition fields live in server code,
  so a block exact port is not possible from the assets; a depth band indicator
  or an approximate carve is.
- Cell noise (below) is used by most shipped biomes (`PositionsCellNoise` 205
  uses, `CellNoise2D` 48) and is a known mismatch.
- `YSampled`: the handler reads `IsInterpolated`, the assets write `Interpolate`
  (same default, so no effect yet).

### Several biomes and the blend between them

A test structure put five of the game's Example biomes side by side
(`Example_Curve_Mapper`, `Example_Mixer`, `Example_Multi_Mixer_Curve`,
`Example_Sampler_Rotated`, `Example_Mix_Height_Optimization`), picked by a
`SimplexNoise2D` selector (scale 120) in narrow ranges, with
`DefaultTransitionDistance` 16 and `MaxBiomeEdgeDistance` 32. The pack also
defines its own instance (`Server/Instances/TerraNova/TN_Parity2/instance.bson`,
a JSON file despite the name: fixed `Seed`, Creative, the world structure), so
`/instance` lists it and every run generates the same terrain. The game loads
pack changes while it runs.

Result (December 14, 2026, Hytale 0.8.1, seed 20261214, 60 chunks, 61,440
columns). The harness evaluates only the biome the selector picks, with no
blending, and groups columns by distance to the nearest other biome:

| Distance to a biome border | Columns | Blocks matching | Surface exact |
| --- | ---: | ---: | ---: |
| 17 to 32 blocks | 3,920 | 100% | 100% |
| 9 to 16 blocks | 12,640 | 99.95% | 97.81% |
| 0 to 8 blocks | 44,880 | 96.70% | 29.93% |

Read: away from a border the preview's terrain is the game's, block for block,
for these biomes, and the biome selector picks the same biome the game does.
The game blends terrain across roughly 16 blocks either side of a border (the
transition distance). That blend is what differs, and the harness does not
model it, so the two lower rows are not an evaluator error measurement.

A per biome row needs a column with no other biome within the structure's
blend reach (transition distance plus edge distance, 48 blocks here). The
ranges were too narrow for that, so there is no per biome row and the exact
columns were not broken out by biome. Distances are measured on an 8 block
lattice, so the bands are approximate.

### Tint coded biomes and the game's blend weights

A second test structure (`TN_Parity3`) gives each of the five biomes a pure
grass tint (red, green, blue, yellow, magenta) and wider ranges (selector scale
400). The game saves a tint per column and blends it across borders, so the
saved tint is the game's own record of which biome, and how much of each, it
used at every column.

Tint storage (`Components.BlockChunk.Data`, decoded on 4,160 chunks with every
index inside its palette): one byte, a little endian `uint16` palette size, that
many little endian ARGB `int32` colors, a little endian `int32` byte length
(1280), then 1,024 column indices packed 10 bits each, least significant bit
first. Blended colors look gamma mixed (for example `3a3afa` one step from pure
blue toward yellow), so weights should be recovered in squared space; not yet
verified.

Result (seed 20261214; 4.26 million columns: 65.3% a pure biome color, 34.7%
blended). Block comparison on the part of 400 chunks that finished before the
run timed out:

| Columns | Count | Blocks matching | Surface exact |
| --- | ---: | ---: | ---: |
| No other biome within 48 blocks | 4,800 | 100% | 100% |
| Border over 32 blocks away | 18,288 | 99.90% | 92.63% |
| Border 17 to 32 blocks away | 93,616 | 99.72% | 69.65% |
| Border 9 to 16 blocks away | 140,736 | 99.60% | 59.34% |
| Border 0 to 8 blocks away | 152,160 | 97.53% | 26.73% |

Only two biomes (red and magenta) got an interior row before the timeout. The
blend reaches well past 16 blocks here, so the transition is wider than
`DefaultTransitionDistance` alone suggests.

How the game's own test instances are built, worth copying: `CubicTest` uses a
different wool block for each terrain feature, a fixed seed and spawn point,
and removes itself when empty; `Test_Features` places its test biome at a fixed
coordinate (a `PositionsCellNoise` over a one entry position list) with a
buffer biome around it, and pins the seed with `SeedOverride`.

### Not covered yet

Biome blending itself (the game's transition between neighbouring biomes),
material providers and prop placement have no game comparison yet. Cell noise
is still a known gap (below).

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
