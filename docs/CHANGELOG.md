# Changelog

All notable changes to [TerraNova](https://github.com/McCal-Codes/TerraNova) are documented in this file.

## Unreleased

### Hytale 0.8.1 compatibility

- **WhiteNoise matches Hytale 0.8.1.** The positional hash changed in the release server, and the preview now matches all 1,080 samples taken from the 0.8.1 JAR. Previews of projects authored against Update 6 can look different for the same seed.
- **Retired nodes are flagged, not deleted.** The 24 node types removed since Update 6 (and five more in the Update 9 prerelease) get a warning in existing graphs and no longer appear in the palette or Quick Add.
- **The palette and Quick Add follow the asset channel.** Both use the same rule, so a prerelease-only node such as `PropDistribution:VerticalBound` is offered only on the pre-release channel.

### Preview

- **Base heights are read from the layout the game uses now.** Hytale 0.8.1 keeps Base, Water and Bedrock under Framework, as DecimalConstants, and ignores the older ContentFields list. The preview read only the older list, so a current world structure previewed with no base height. Both layouts are read now, and the current one wins when a file has both.
- **Base height edits reach the game.** The Base, Water and Bedrock sliders in World structure settings now write the Framework layout the game reads, so an edit shows in the sliders, in the preview and in the exported pack. Export also moves older ContentFields heights into Framework whenever Framework has no value for them; before, it did so only when Framework was empty, and a pack with other Framework entries kept heights the game ignores.
- **Caves in the preview.** A biome that carves caves with a Graph node now shows them. The preview builds a cave network from the same generator file the game uses, so tunnel width, wall noise and depth are the game's; the layout is not, because the game's random numbers and several pass types are not in its files. The note on the preview says so, and gives the heights where the game can carve. Turn it off with Approximate caves in the voxel settings. Generators written inline on the node are not carved yet.
- **Region maps draw the game's biome tiles.** The selector map of a real region now shows its tiles, rivers and coast instead of noise. Three things were missing: the `Selector` node and the comparison nodes it works with (`LessOrEqual`, `LessThan`, `GreaterThan`, `GreaterOrEqual`, `Comparator`, `And`, `Or`, `Nor`, `Xor`, `Not`), the cell positions a world structure lists under Framework, and the `CellValue` return type, which gives a whole cell the value sampled at its center. Cell positions follow the game's own grids, offsets, scaling and 2D jitter; a layout built from clusters, field functions or imported position lists still draws the older approximation.
- **Biomes on the selector map can be told apart when their colors are close.** Each biome carries a small number that matches a key beside the map, and pointing at a key entry dims everything else. The **Key and labels** menu switches between numbers, names and no labels, and shows or hides the key; both choices are remembered.
- **Biome Placement adapts to its panel and follows your edits.** In a wide panel the ranges and the selector map sit side by side; in a narrow one they stack. The map recolors while a range is dragged instead of reloading, range rows carry the same numbers as the map, and pointing at a row picks that biome out on it.
- **New Normalizer, Scale, Slider, Plane, Box and ColumnLinear nodes show each setting once.** A node added from the palette listed these settings twice, under TerraNova's name and under the game's. The preview followed one copy and the saved file the other, so an edit could show in the preview and be missing from the file. Nodes opened from a file were not affected.
- **SelfMix, the new density node in Hytale 0.9, is supported.** It blends its Other input with its Gauge input, and a Ratio Curve turns the Gauge value into the share of Gauge that gets through. It opens with all three inputs connected, previews with the game's math, is in the palette, and saves back under the game's names. Before, it previewed as flat and a save added an unused setting to its curve.
- **Hand-written worldgen files save correctly.** Files written by hand or by other tools often carry no node IDs, and TerraNova took some for its own old format. Found by re-saving the worldgen files of 63 mods: a Cache density was saved with `Input` in place of `Inputs`, a Floor pattern's `Floor` became `Limit`, and a Mesh2D point generator lost its scale and seed. All three now survive a save.
- **A biome's material provider is saved the way it was written.** The `ExportAs` on a biome's top Solidity was dropped, which broke files importing it by that name. A top provider with no Solidity around it (an Imported, Queue or Constant) was wrapped in one, which set what fills open space. Both are now kept as they are. An older SpaceAndDepth written with `Depth` and `Space` is also saved as it came, instead of gaining two empty layers. A Box prop keeps its `BoxBlockType`, which the game's own files and 10 mods carry.
- **The thread setting now uses the name the game reads.** TerraNova saved it as `CustomConcurrency`, which the game ignores; the name there is `ConcurrencyOverride`, and "auto" there is 0, not -1. Files with the old name still open (with -1 read as auto) and are saved under the new name, with the old key removed. New projects and the bundled templates use the new name, and the file check points out the old one.
- **BufferCapacityFactor follows the game.** A Settings file that leaves it out now opens at 0.1, the value the game uses, instead of 0.4. Values under 0.1 are no longer marked invalid (the game accepts anything from 0 up, and its own file used 0.075 before 0.15), and the slider moves in steps of 0.025 so it can show them; before, moving it rounded to one decimal. New projects start at 0.15, the game's current value.
- **Heads-up: a save can turn on two settings the game was ignoring.** Older files sometimes write a position offset as `OffsetX`, `OffsetY` and `OffsetZ`, and a vector Cache's input as `VectorProvider`. Hytale 0.8.3 does not read those names. A save writes them under the names it does read (`Offset` and `Vector`), so the offset or vector starts to apply and the generated world can change without any edit. Seen in 9 files across two of eight mods checked on the 0.8.3 server.
- **Saving no longer adds four settings to Prefab props that the game does not read.** LegacyPath, LoadEntities, MoldingDirection and MoldingChildren were written into every Prefab, and the 0.8.3 server warned about each as an unused key. A new Prefab no longer starts with them either, so they are gone from its panel. Values already in a file are kept and still shown.
- **Saving no longer drops a cell noise node's return settings.** Opening and saving a file with a `PositionsCellNoise` node removed the density and default value of a `CellValue` return type, and the delimiters of a `Density` return type, leaving the node broken in game. Both now survive a save, and the cell value density shows as its own input on the node.
- **Saving no longer changes biome ranges.** Opening a world structure limited its ranges to -1..1, widened very thin ones and sorted them, and saving wrote that back. Shipped regions use limits such as -2 and 2. The file's own ranges and order are now kept; the range bars draw anything past the axis at its end.
- **Saving and exporting no longer damage spawn positions.** A world structure's `SpawnPositions` lost its `Offset`, and a filtered spawn list was replaced by a plain grid. They are now written back exactly as the file has them.
- **Nested material layers survive a save.** `SpaceAndDepth` nodes keep every layer, whatever its thickness type, along with their depth direction and limit; before, a single layer was dropped whole and more than two could not be edited. Layers now open as nodes of their own.
- **Material queues keep every entry.** A queue is only shown as a `Conditional` when that says the same thing. Queues with upper limits, several ranges, entries in between or no fallback stay queues; before, the parts that did not fit were lost.
- **Water keeps its levels.** Saving a biome keeps the water's base heights, its bottom and any further bands, and no longer drops a fluid set inside a block. A biome whose root is a queue with its own `Solidity` is no longer wrapped in a second one, which hid its water. The `Solidity` node now shows its Solid and Empty inputs.
- **`Slider`, `Scale` and `Sqrt` are saved with their input where the game reads it.** Before, the input was written under a name the game does not use.
- **Skipped nodes stay skipped.** A node the game's file turns off keeps that through a save; before, saving turned it back on. It shows a SKIPPED mark, its Skip setting is in Properties, and previews leave it out as the game does.
- **3D and cell noise keep a different scale per axis.** Before, the vertical scale was replaced by the horizontal one.
- **Constant vectors keep their values.** Before, a constant feeding another vector node, or a spawner's offset, was saved as zeros in a form the game does not expect there.
- **Gradient, cached and exported vectors and `Density` props are saved with their input where the game reads it.** Before, an input connected in the editor was written under a name the game does not know, and gradient and cached vectors from a game file were left out of the preview. Files saved with the old names open with the connection in place.
- **Every input port now has the name the game reads.** Curve, pattern, position, material and prop nodes, with `MultiMix`, `DensitySelector`, `TerrainDensity` and `Pipeline`, wrote some connections under names the game does not know, so connections made in the editor were lost in the game. Conditions, prop distributions and layer thicknesses, which offered a single unnamed input, now show their real ones. A test now checks each port of every node the game has. Files saved with the old names open with their connections in place. Undo steps kept from an earlier version are dropped once, because they hold the old names.
- **Nodes that share a name open as the right kind.** A density such as `Sum`, `Inverter` or `Constant` could open as the curve, material or tint of the same name, with its inputs unconnected. The port it is connected to now decides.
- **`Striped` materials follow their stripes.** The preview now places the material at the heights in `Stripes`, as the game does.
- **`Offset` nodes have an `Offset` input.** On prop, pattern and position `Offset` nodes, the offset of an opened file now connects to a port, and a connected constant vector moves the position preview. Position `Offset` nodes and constant vectors are no longer marked as missing a required field when they have their value. An offset typed on a prop or pattern node is saved as the `X`, `Y`, `Z` point the game reads; before, it was written in a form the game's files do not use.
- **Every connection in the game's files has a port.** The comparison nodes, `Selector`, `Equal`, `Nor`, `Xor` and `Trig` now have their inputs and are in the palette. `Box`, `Column`, `Cluster`, `Density` and `Orienter` props, `Random` directionality, `Gradient` and `Mesh3D` positions gained the inputs they were missing. An input the game ignores, such as a second one on an `Inverter`, shows as Unused and is kept. The preview now works out `Trig` and `Equal`, and a `Gradient` follows its connected axis.
- **Prop directions, column scans and cluster weights survive a save.** Before, the pattern of a `Random` directionality was replaced by an empty floor, a column scan lost its result limit, order and base height (a limit of 0 finds nothing in the game), and every prop in a cluster got the same weight.
- **Blocks, meshes and repeated IDs survive a save.** A block with a fluid, a rotation or an upside-down placement is no longer cut down to its name in columns, boxes and block lists. A `Mesh2D` keeps its height (`PointsY`), its seed and separate scales; before, the height was saved as 0 and every seed as `A`. A file that uses one ID for several nodes no longer has them merged into one. The vectors inside a graph pass are saved as the points the game reads, and a `MoldingDirection` written as `Down` is no longer reset to none.
- **A file that holds one assignment, prop or position is saved as what it is.** Its first node used to get a density's ID, and settings typed on a prop or position there could be written under the editor's own names, which the game does not read.
- **Prop entries keep their `ContextPrecision`,** and props inside a union keep their offset.
- **Floor patterns, vector warps and nested tint bands are saved whole.** Before, a floor pattern's block was saved under the wrong name, a vector warp lost its direction, and a tint band holding another provider became a plain color.
- **Position filters keep their ranges.** Opening a biome cut every `FieldFunction` position filter down to one minimum, so saving turned a range such as 0.4 to 0.6 into 0.4 to 1000 and dropped any second range, which let props spawn where the file kept them out. Filters now open as the game's own node with their positions connected, and every range can be edited, added and removed in the properties panel.
- **Saving no longer wipes a prop entry after its tab was opened.** Opening a prop tab marks one of its density nodes as the preview output, and the next save wrote that single node in place of the whole prop entry, losing its positions and assignments. A prop entry is now always saved from its own root.
- **Exported prop positions are in the game's format.** Anything inside a `Positions` prop distribution could be written out in TerraNova's own format, with node types and field names the game does not know. It is now converted like every other node.
- **Saving no longer changes `Cache` nodes.** Their `Capacity` was saved as 1 whatever the file had, and their `ExportAs` name was dropped, so a file that imported that density lost it.
- **Imported densities are found by their export name.** An `Imported` node now resolves the way the game does: by the `ExportAs` name, whatever the file is called and however deep it sits in the Density folder, and exports that import other exports load too. Before, only a file named after the import was found, so the game's own regions (whose selector imports `Biome-Map` from `Density/Maps/Map_Default.json`) read as zero. The selector map uses the same loading, so it no longer shows one flat color for an imported selector.
- **Biome borders on the selector map.** The map now fades one biome into the next across the world structure's transition distance, the way the game does, so the width of a border is visible. The rule was measured in game: the neighboring biome is at about half strength on the border and gone half the transition distance in.
- **A warning for base heights the game will ignore.** A world structure that keeps Base, Water or Bedrock only in the older ContentFields list now shows a warning naming those heights, because Hytale 0.8.1 reads them as 0. The Eldritch Spirelands and Tropical Pirate Islands templates shipped that way and are converted.
- **Terrain under a cave graph no longer disappears.** The Graph density node, which the game's own biomes use for cave networks, arches and roots, had no evaluator and read as 0, which removed the terrain above it. It now reads its background value and is marked as an approximation, because the caves themselves are not carved yet. Checked against chunks the game generated: the shipped Kweebec biome went from 76% to 94% of blocks matching.
- **A world's seed now previews that world.** Paste the Seed number from a world's config.json into World seed and the terrain matches the game. The game keeps only the low 32 bits of that number, and the preview now does the same; before, a pasted seed drew a different world. Checked against Hytale 0.8.1: all 7,864,320 blocks of 24 generated chunks of a single biome test world matched.
- **Compare uses one color scale.** Equal values now get the same color in both panes, and each pane shows the scale it is drawn on. "Shared color scale" in Compare settings turns it off when you want each pane stretched over its own range.
- **The biome selector map shows what it sampled.** The legend lists each range's share of the sampled map and adds the fallback biome when any of the map falls outside every range. The range table's percentage is labeled as band width, which is a different number.
- **World preview names its data source in the viewport**, so saved, mixed and synthetic terrain can be told apart with the controls collapsed.
- **Compare names nodes instead of showing ids.** Nodes of the same type are numbered, comments and frames are left out, and a pane whose node was deleted goes back to "Select node".
- **One preview frame for every context.** Density, material and prop previews share one shell. Whether the settings panel is open is remembered separately for split and full preview, and survives switching between them. When the preview is too narrow to dock the settings, they open as a drawer and focus returns to the Settings button on close.

### Layout

- **Side panels give way before the editor does.** In a narrow window the Nodes and Properties panels shrink toward their minimum, then the right panel folds to its rail, so the editor keeps a usable width. Chosen widths return when the window widens.
- **The editor toolbar folds to icons** when its labels no longer fit, instead of being cut off at the right edge.

### Accessibility

- Spinners hold still under the system's reduced-motion setting, and camera preset buttons jump straight to the view.
- Dropdowns and preview canvases have names for screen readers; the biome legend selects a range from the keyboard.
- Text smaller than 10px is gone.

### Settings

- **Assets** names the active channel, reports a failed read instead of showing nothing, and ignores a stale result when you switch sources mid-check. The pre-release source is now picked as an `Assets.zip` file.
- **About** credits Hypixel Studios for the WorldGen V2 documentation, assets and server used to verify compatibility and previews.

## [0.1.8-alpha.6] — 2026-09-01 — Closed alpha

Sixth **McCal-Codes** closed-alpha build. **Install:** [Releases](https://github.com/McCal-Codes/TerraNova/releases) — tag `v0.1.8-alpha.6`.  
**Updates:** Users on `v0.1.8-alpha.4` receive this build via the in-app updater (~3s after launch when auto-check is on). `v0.1.8-alpha.5` was prepared but never published, so everything listed under it ships here too.

### Highlights

- **The map Hytale actually draws** — the 2D preview can now render a biome's `MapColor` under the game's own relief shading, ported from Hytale's source rather than approximated.
- **110 node types you could not build before** — the editor's node set is now derived from Hytale's asset registry, so every type Update 6 registers is available, including the whole world-structure graph subsystem.
- **Amplitude works again** — it had been hidden as a legacy node and offered a replacement that changed what it did.
- **No more glass** — the last translucent, blurred panels are opaque.

### 2D map

- **Hytale map style** joins Heat and Topo in a single map-style picker. Colour comes from the biome's `MapColor` — the field `BiomeJsonLoader` documents as "the color to be used on the world map for this biome", which most shipped biomes define and which the editor had been ignoring.
- Relief shading is a direct port of `ImageBuilder.shadeFromHeights`: bilinear cardinal and diagonal gradients with the cardinals weighted twice, a fixed `dy` of 3, and the game's own light direction and ambient/diffuse split. These are not tunable, because they are not tunable in Hytale. Tests pin them against output from the Java method itself.
- A biome with no `MapColor` renders in neutral grey and says so, rather than being given an invented colour.
- The printed-topo style stays — it is still the best way to read exact elevations. Existing users keep it; the old `usgsTopoStyle` preference migrates across.

### Nodes and schema

- The node schema is now generated from `AssetManager.java`'s registry and each asset's codec — 313 types, 1299 fields, with enum fields resolved to their constants so they offer a choice instead of free text.
- **Vector providers went from 5 to 18**, position providers from 24 to 27, materials from 14 to 17, prop distributions from 5 to 8, props from 22 to 23, density functions from 81 to 98.
- Ten categories that had no editor support at all — node and edge selectors and actions, graph passes, return types, content predicates and suppliers, distance functions and noise — are grouped below the terrain categories under one **World structure graph** heading, collapsed by default.
- Types are keyed by category rather than by name. Forty-eight type names are registered under more than one category, `Imported` under nineteen of them.
- Nodes with no bespoke editor component no longer report themselves as "not in the TerraNova palette".
- **Eighteen node types that the generator would reject are no longer offered** — prefixed Environment and Tint spellings, `Environment:Imported`, `Tint:Imported`, `Position:Mesh` and others. Each was checked against the registry and against every shipped asset file before being retired; existing graphs still open them, with a badge and a suggested replacement where one exists.
- Hand-written node defaults are kept where they exist; generated ones only fill gaps. A generated default is whatever the Java field was initialised to, which is often the inert value.

### Interface

- Every remaining `backdrop-blur` is gone, and the translucent backgrounds under them are solid. A lint rule keeps them from creeping back.
- Voxel preview controls are grouped — Density range, Volume, Framing, Materials and Scene — instead of eleven checkboxes under one heading, with the framing buttons beside the settings they act on.

## [0.1.8-alpha.5] — 2026-08-01 — Closed alpha

Fifth **McCal-Codes** closed-alpha build. **Install:** [Releases](https://github.com/McCal-Codes/TerraNova/releases) — tag `v0.1.8-alpha.5`.  
**Updates:** Users on `v0.1.8-alpha.4` receive this build via the in-app updater (~3s after launch when auto-check is on).

### Highlights

- **Terrain now matches Hytale's generator** — Noise, fBm and seed derivation reimplemented against Java's RNG, including Update 6's WhiteNoise, so previews line up with what the game actually generates.
- **World seed** — Set a seed in preview settings and see the terrain the game would produce for it.
- **Native macOS menu bar** — File, Edit, View, Window and Help, with Settings at `Cmd+,`. Copy, paste and undo now behave correctly in text fields.
- **Settings, rebuilt** — Search across every setting, see what you've changed, and reset any of it. Ten focused categories replacing card grids.
- **Cave and void view, cutaway presets** — Separate enclosed caves from voids that breach the surface, and slice terrain by preset.
- **Sign in with Hytale** — Bridge targets your signed-in player by default.

### Worldgen accuracy

- Noise, fBm, combinators and overrides reimplemented against Java semantics, with a `JavaRandom` port (`javaStringHashCode`, `deriveNodeSeed`, per-octave offset draws) so seeds derive the way Hytale derives them.
- Update 6: WhiteNoise implemented bit-exact; MultiMix's keyed inputs wired positionally; V2's Constant vector provider read correctly.
- Parity harnesses for fBm, cell noise, noise defaults and seed chaining, rebaselined on the Update 6 jar.
- **World seed** threaded through the density and voxel evaluation paths and into the evaluation fingerprint, so changing it re-evaluates rather than reusing a cached result.

### Preview

- **Void classification** separates enclosed caves from voids that breach the surface, with counts and a dedicated colouring.
- **Cutaway presets** replace hand-positioning a plane; the fluid config from the last extraction is retained so a cutaway re-extract stays faithful.
- Voxel extraction, mesh building, material resolution and auto-fit updated to match.

### macOS

- **Native menu bar** — TerraNova, File, Edit, View, Window and Help. The Edit menu is not cosmetic: macOS routes copy, paste and undo through menu items, so text fields now behave correctly in the desktop app.
- **Blank windows recover on their own** — if the interface stops responding for 20 seconds the view reloads, at most twice per session, and always records why. Turn it off with Developer → "Recover automatically from a blank window".

### Settings

- **Search** every setting by name, description or synonym (`autosave` finds Instant save), with `@modified`, `@developer`, `@experimental`, `@advanced`, `@restart`, `@user` and `@project` filters that combine with free text. `Ctrl`/`Cmd`+`F` to focus.
- **Modified indicators and reset** — changed settings show a badge and a reset button; each category offers "Reset section", and the sidebar shows how many differ from defaults.
- **Ten categories** — General, Editor, Preview & performance, Files & backups, Hytale assets, Shortcuts, Account, Developer, Updates, About. Old deep links to the `system` tab still resolve.
- **Real controls** — toggles, radio groups and number fields instead of full-width cards that read like navigation.
- **Operations separated from preferences** — asset sync, backups, cache repair and diagnostics moved beside the settings that configure them rather than into the settings list.
- Reachable from Home with `Cmd+,`; previously only from the editor or first-run onboarding, so with no project open there was no way in.
- The panel no longer resizes when switching categories.
- **Launch opens to Home** rather than reopening the last pack; reopening is opt-in under General.
- The sidebar follows the WAI-ARIA tabs pattern — one Tab stop, arrow-key navigation, and arrows move focus without activating (previously, arrowing past a category fired its hardware detection and asset staleness checks).
- Fixed deep links to the Account tab, which were silently ignored.

### Diagnostics

- Crashes are written to `~/Library/Logs/TerraNova/crash.log` at the moment they happen, so a force quit still leaves evidence and the log survives the reload that used to erase it.
- A blank window explains itself instead of sitting empty: the error and component stack are shown in-app, and a stalled startup, a lost WebGL context, or a splash overlay that never lifted are each named rather than looking identical.

### Bridge

- The sidecar starts on macOS and Linux, not only Windows.
- Compare a chunk generated by the game against local evaluation, to find where they diverge.
- Live player resolution prefers a signed-in player's UUID, falling back to the newest save file, and reports which path it took.
- Plugin builds against Update 6.

### Account

- Sign in with a Hytale account from Settings → Account, with the signed-in player used as the bridge target by default. The OAuth callback handles real browser behaviour.

### Performance

- Settings are parsed once at startup instead of 23 times, and changing a setting no longer re-serialises the entire store on every keystroke. Pending writes flush on quit.

### Developer

- **Dev Lab** — developer-only workspace at `?dev-lab=1` (dev builds only) for running density cases against the evaluator.
- Evaluation fingerprint coverage guard: adding a field to the fingerprint input without accounting for it now fails to compile, catching the class of bug where new state reaches the evaluator but not the cache key and the feature silently does nothing.
- Hytale asset smoke suite runs on macOS and Linux, covering every shipped Examples biome.

### Developer workflow

- One-command startup: `pnpm start` launches the desktop dev build after checking Node, pnpm, Rust and Cargo, installing dependencies only when stale, and verifying port 1420 is free.
- Added `pnpm dev:web`, `pnpm dev:desktop`, `pnpm dev:lab`, and `pnpm dev:doctor`.
- Fixed duplicate Vite dev servers: `dev.bat` started Vite and then ran `pnpm tauri dev`, whose `beforeDevCommand` started a second one. Tauri is now the only owner, and the launcher refuses to start when port 1420 is already serving.
- Removed the `predev` hook that ran a full `pnpm install` on every dev start.
- Double-click wrappers for all three platforms (`dev.bat`, `dev.command`, `dev.sh`), each delegating to `pnpm start`.
- `pnpm sync:hytale` accepts `--channel release|pre-release`, and records the channel and sync time in the cache manifest.

## [0.1.8-alpha.4] — 2026-06-21 — Closed alpha

Fourth **McCal-Codes** closed-alpha build. **Install:** [Releases](https://github.com/McCal-Codes/TerraNova/releases) — tag `v0.1.8-alpha.4`.  
**Updates:** Users on `v0.1.8-alpha.3` receive this build via the in-app updater (~3s after launch when auto-check is on).

### Highlights

- **Atmosphere tab tint editing** — Tune SimplexNoise2D seed/scale/octaves/persistence/lacunarity and delimiter bands from the biome **Atmosphere** tab without opening the Tint graph; Advanced collapse exposes full range editing
- **Preview fidelity honesty** — Fidelity badge scores only density nodes on the active preview path; approximated nodes (Pipeline, GradientWarp, cave carvers, etc.) show a named callout with a link to Issues
- **Launch & session polish** — Failed project/file restore shows toasts instead of silent failure; empty project trees no longer block reopening your last file; License and Notice viewers in Settings
- **Voxel material legend** — Hide or show individual block materials from preview settings; mesh rebuilds instantly without re-evaluating density

### Icons & navigation

- **Semantic file tree icons** — Biomes, weather, environment, materials, world structures, prefabs, and settings JSON show distinct Lucide icons (path-aware under `Server/HytaleGenerator/Biomes`, `Server/Environments`, etc.)
- **Referenced Assets row icons** — Asset Tools referenced-asset rows show kind icons (weather textures, environment weather) beside the existing status dot

### Onboarding, session & settings

- **Session restore reliability** — `sessionRestoreReady` flag decouples file reopen from directory tree population; invalid saved project clears session with a warning toast; file open failure clears stale `currentFile` and notifies
- **Onboarding Step 4** — **Getting Started** doc link plus hint that in-editor docs are available via **F1**
- **License & Notice** — Settings → About opens readable modals for LGPL **LICENSE** and **NOTICE** (no longer “coming soon”)
- **What’s New sync** — Manually closing What’s New from Settings marks the current version as seen (matches home-screen dismiss behavior)

### Atmosphere & tint

- **TintDensityField** — Simple block on Atmosphere tab for typical `DensityDelimited` + `SimplexNoise2D` biomes
- **TintDelimitersField** — Shared gradient bar + per-band color/range editor (also used in Properties for Tint nodes)
- **biomeTintUtils** — `readTintDensity`, `updateTintDensity`, `readTintDelimiters`, `updateTintDelimiters`, `isSimplexNoise2DTint`
- **Open Tint graph** link when stacks use exotic density patterns (TerrainDensity, SliderDensity, dual-sample slope) that stay graph-only

### Preview fidelity

- **Path-scoped fidelity** — `computePreviewFidelityScore` ignores material/prop nodes and off-path density; wired into live preview evaluation
- **PreviewApproximatedCallout** — Bottom preview chrome lists up to three approximated node labels/types with “N more” and **Open Issues panel**
- **GradientWarp** — Marked approximated (finite-difference eval)
- **Material column preview** — Callout when the material stack uses passthrough nodes (`Material:Surface`, `Exported`, etc.) pointing testers to Voxel preview on Terrain

### Voxel preview QoL

- **Legend visibility toggles** — Per-material checkboxes under Voxel settings → **Legend visibility**; hidden materials filtered in `buildVoxelMeshes` with cached volume rebuild
- **Smoke test stability** — Hytale Plains1_River voxel smoke test timeout aligned with sibling cases (20s under full CI load)

### Fixes

- **File icon heuristics** — `Env_*` environment JSON and `/Biomes/` path segments resolve correctly; file tree passes full path for icon lookup

## [0.1.8-alpha.3] — 2026-06-15 — Closed alpha

Third **McCal-Codes** closed-alpha build. **Install:** [Releases](https://github.com/McCal-Codes/TerraNova/releases) — tag `v0.1.8-alpha.3`.  
**Updates:** Users on `v0.1.8-alpha.2` receive this build via the in-app updater (~3s after launch when auto-check is on).

### Highlights

- **Pre-release node layer** — Cube, Axis, and Angle density nodes are now available when the pre-release Hytale asset channel is selected in Settings → Hytale Assets. They show a teal **PRE** badge in the palette and on the canvas, export correct Hytale JSON, and generate proper density previews
- **Smarter property sliders** — Drag the field label to scrub values; rate scales with the field range so fast and fine moves feel natural. Shift+drag for 10× finer control. Scroll wheel on the number input. Click a number to select-all for quick replacement
- **Validation fixes** — Pre-release nodes used on the wrong channel now show a **Remove node** quick-fix in the Validation panel. OffsetConstant `Input` connections now round-trip correctly through Hytale JSON export/import

### Pre-release nodes

- `Cube`, `Axis`, and `Angle` hidden from palette on release channel; visible with **PRE** badge on pre-release channel
- `isPrereleaseTypeKey` check wired into palette filter, `BaseNode` badge renderer, and `analyzeGraph` diagnostics
- `Axis` SDF evaluator: perpendicular distance to infinite line via cross product
- `OffsetConstant` added to `DENSITY_NAMED_TO_ARRAY` and `HYTALE_ARRAY_TO_NAMED` — `Input` connection no longer dropped on export
- `Axis` vector field converted to Hytale `Point3D` format on export (was exporting lowercase `{x,y,z}`)
- Verification test suite (`prereleaseNodeExport.test.ts`) prints full Hytale JSON for manual schema comparison

### Property panel

- Slider label drag-to-scrub: 200px spans the full `[min, max]` range; Shift = 10× finer; `setPointerCapture` keeps tracking outside the element
- Scroll wheel on number inputs (Shift for fine step)
- Click number input to select-all for fast overwrite
- Empty state shown in `CurvePointList` when no points exist

### Auto layout

- Default node spacing increased: `nodesep` 50 → 80, `ranksep` 80 → 140 for the default preset; comfortable preset raised proportionally
- `tidyUp` grid snaps at 40px steps (was 20px) so manually placed nodes breathe more after a tidy

### Community mods foundation

- Rust command module (`community.rs`) with `CommunityMod` and `ModIndex` types and two stub commands: `fetch_community_mod_index` and `list_installed_community_mods`
- TypeScript IPC wrappers in `src/utils/communityMods.ts` — ready to wire into a future UI panel
- No UI yet; groundwork only

### QoL & accessibility

- Drag handle hit area widened to 5px with a 1px visual indicator on hover/active
- Toast durations per type: errors linger 8s, warnings 6s, success/info 4s; max 6 toasts before oldest is evicted
- `DropdownField` label now properly associated with its `<select>` via `useId`
- `ToggleField` uses `role="switch"` + `aria-checked`; decorative thumb is `aria-hidden`
- `SyncProgressModal` progress bar has `role="progressbar"` with `aria-valuenow/min/max`
- Toasts use `role="alert"` for errors/warnings and `role="status"` for success/info

### Performance

- **Voxel mesh rebuild** — `hexToRGB` is now cached per unique color string inside `buildWorldMeshes`; previously called once per exposed face vertex, re-parsing the same ~40 hex values tens of thousands of times per rebuild
- **EditorCanvas re-renders** — Reduced from 11 independent Zustand subscriptions to 2 grouped `useShallow` selectors; store updates no longer trigger up to 11 separate re-render checks on the component that owns the entire flow canvas
- **PreviewPanel re-renders** — Collapsed 18 individual `usePreviewStore` subscriptions into 2 `useShallow` groups; parent re-renders no longer cascade into Three.js and canvas children unnecessarily
- **ThresholdedHeatmap** — Consolidated 16 individual store subscriptions into one `useShallow` call and wrapped with `React.memo`; heavy canvas redraws now only happen when relevant state actually changes
- **Preview3D** — Wrapped with `React.memo`; loading-state changes in PreviewPanel no longer reconcile the entire Three.js `<Canvas>` tree
- **NodePalette** — `visibleDefaults`, `grouped`, `sortedCategoryOrder`, and `groupedSnippets` are now memoized with `useMemo`; previously recomputed on every node selection
- **Heatmap2D / ThresholdedHeatmap** — Converted from eager imports to `React.lazy()`; their code (plus `contourLines.ts`, `topoMapStyle.ts`, colormaps, and shape overlay utils) no longer loads at startup — only when the 2D preview tab is first opened
- **CurveCanvas drag** — Canvas `.width` / `.height` assignments (which clear the canvas and force GPU texture reallocation) are now guarded behind a size-change check; previously triggered on every mouse-move event during curve drags
- **Build output** — Added explicit `minify: "esbuild"` + `cssMinify: true`; React, React DOM, and Zustand extracted into a stable `vendor` chunk so the WebView cache survives app updates that don't touch core dependencies

### TypeScript hygiene

- Replaced `any` types across `voxelMeshBuilder.ts`, `splashProgress.ts`, `CameraPresets.tsx`, `projectHealth.ts`, `stores/slices/types.ts`, and several test files with proper narrowed types
- Remaining unavoidable `any` annotations suppressed with targeted `eslint-disable-next-line` comments



Second **McCal-Codes** closed-alpha build. **Install:** [Releases](https://github.com/McCal-Codes/TerraNova/releases) — tag `v0.1.8-alpha.2`.  
**Updates:** Users on `v0.1.8-alpha.1` receive this build via the in-app updater (~3s after launch when auto-check is on).

### Highlights

- **Invalid JSON read-only mode** — Corrupt generator JSON opens in a raw text editor instead of failing silently; graph editing and save/export are blocked until the file is fixed and reopened
- **Project Health** — Title-bar scan surfaces pack validation errors/warnings with one-click open-in-editor
- **localStorage hardening** — Safer settings/session persistence with quota recovery (prunes large undo blobs) and path sanitization
- **Auto-download updates** — When auto-check is enabled, available builds download in the background; restart from the status bar to apply

### Invalid JSON & editor safety

- Rust `read_asset_file_text` returns raw text for broken JSON; parsed `read_asset_file` still errors with a clear message
- **InvalidJson** editing context shows read-only CodeMirror with the parse error; toolbar graph actions disabled
- Save, instant save, export, and atmosphere saves blocked with a single toast message
- Status bar shows **Read-only** while invalid JSON is open

### Project health & diagnostics

- **Project Health** panel (title bar) runs `validate_asset_pack` and lists issues by severity
- Open affected file or reveal in folder from the panel

### Persistence & QoL

- `safeLocalStorage` helpers used across settings, recent projects, pack wizard prefs, and session restore
- `strictJsonParse` for file loads; clipboard and layout picker use sanitized paths
- Graph sanitize-on-save strips invalid React Flow nodes/edges from biome sections before write

## [0.1.8-alpha.1] — 2026-06-10 — Closed alpha

First **McCal-Codes** closed-alpha build for Windows, macOS, and Linux testers.

**Install:** [Releases](https://github.com/McCal-Codes/TerraNova/releases) — tag `v0.1.8-alpha.1` (prerelease, not Latest).  
**Tester guide:** [docs/BETA_TESTING.md](BETA_TESTING.md) (platform matrix, first-run checklist, pack backup, bug reports).

### Highlights

- Four-step **onboarding** with in-wizard Hytale **release** asset sync and walkthrough links
- **Create Pack** wizard with visual prefab picker (no 7k-item wall) and bundled biome/world templates
- **Pack backup** prompt before opening existing projects; settings for default backup location
- **Preview settings sidebar**, diagnostics navigation, and **Issues** clipboard export
- **Bug reporter v2** with screenshots, file attachments, and McCal-Codes GitHub issue prefills
- **Per-user Bridge save discovery** — no hardcoded developer save/mod paths
- Signed updater artifacts on `v0.1.8-alpha.1` (in-app update when the prerelease is published)

### Onboarding & first run

- **OnboardingDialog** (home screen, four steps):
  - Step 1–2: welcome and workspace orientation
  - Step 3: Hytale asset sync — same flow as **Settings → Assets**; pre-fills **release** install path and **Common** overlay when Hytale is installed; **Browse** + **Sync now** in the wizard
  - Step 4: links to in-app walkthroughs and docs for pack/world building
- **What to test modal** — After onboarding, shows a closed-alpha checklist (onboarding, Create Pack, preview, export, pack backup, bug reporter); dismiss once per `0.1.8-alpha.1` build via `AlphaWhatToTestDialog`
- **Hytale asset sync fixes:**
  - Common overlay auto-resolves from release `Assets.zip` or source folder when enabled but path was empty (fixes Step 3 “Choose a Common asset overlay path” failure)
  - `SyncProgressModal` closes on `hytale-sync-error` so a failed sync does not trap the UI behind a black backdrop
- **Startup hardening** — Top-level `ErrorBoundary` and splash failsafe so a render error does not leave a blank window

### Create Pack & templates

- **Simple mode** — Hytale-style Pack Group/Name, biome template picker, auto-paired world structure
- **Advanced mode** — Atmosphere import, **StarterPropPicker** / **PrefabPickerPanel** with filter + side-by-side 3D preview, reference biomes from `templates/references/`
- **Prefab picker QoL** — Quick-pick suggestions, category/subfolder browse dropdowns, search and category chips; Review step confirms selection
- Bundled starters: forest-hills, shattered-archipelago, tropical-pirate-islands, eldritch-spirelands, void (+ inline Simple Hills `basic` template)

### Editor & properties

- **Structured property fields** — Dedicated editors for curves (`BareManualCurveField`, `FunctionForYField`), switch cases, nested constants/colors, imported refs, and array items (replaces opaque JSON for common node shapes)
- **Color pickers** — Atmosphere-style pickers including top-level **Color** on `Tint:Constant` nodes
- **Node palette memory** — Remembers expanded categories and density subcategories; auto-expands the category matching the current editing context
- **Frame nodes** — Click-through body so nodes inside frames stay selectable; title bar for select/drag/resize; frames annotate only (`$Groups` on export, not editor collapse groups)
- **Docs panel** — Reflow and wrapping in the narrow sidebar, consistent with Properties
- **Density import** — Section nodes and import category resolution improvements for nested material/density ports

### Preview & diagnostics

- **PreviewControlsSidebar** — Collapsible settings rail in split view (**Settings** toolbar button or edge chevron); restores labeled access vs. gear-only drawer
- **Diagnostics navigation** — Click an issue to jump to the node/field; severity styling shared across Validation panel and preview strip
- **Issues panel** — Project-wide legacy section auto-expands when the canvas is clean but other files have hits; **Copy all issues** to clipboard; filter applies to project-wide legacy hits
- **Compare view** — 3D panes lazy-load `Preview3D` to avoid mounting WebGL until needed
- **Preview HUD** — Material legend and performance overlay drag correctly when anchored from right/bottom

### Export, assets & Hytale fidelity

- **Export Asset Pack** (`Ctrl+Shift+E`) — `{Group}.{Name}/Server/HytaleGenerator/...` layout; material constants export as `{ Solid, Fluid: "", SolidBottomUp: false }`
- **Hytale release alignment** — Asset sync, block icons, and validation target the user's **release** install (`Assets.zip` / `latest`) unless pre-release is explicitly chosen
- **Environment lookup** — Custom pack environments under `Server/HytaleGenerator/Environments/` resolve correctly (fewer false unknown-environment warnings)
- **Legacy scanner** — Project-wide deprecated node hits (amber file-tree dots, Issues badge, field-aware replace in other files)

### Bridge (experimental — not in first alpha test plan)

- **Per-user save discovery** — `save_roots` / `hytaleSavePaths` discover `UserData/Saves` via `bridge-active-save.txt`, activity heuristics, or newest save — **no** hardcoded Worldgen V1 / developer mod defaults
- Bridge dialog lists `mods/` packs under the resolved save; export/browse defaults via `resolveDefaultExportModsRoot()`
- Loopback sidecar (`127.0.0.1:7854`), JVM plugin, live player/world discovery, region chunk read path (see in-app Bridge docs)
- **Alpha scope:** Bridge needs more polish; [BETA_TESTING.md](BETA_TESTING.md) focuses on export + in-game testing for this cut

### Pack backup & safety

- **AlphaPackBackupDialog** — Prompt when opening an existing pack (Open, Recent, guarded open paths)
- Full folder copy to `.terranova-backups/{PackName}-{timestamp}` beside the pack, or a custom location
- **Don't ask again for this pack** — Per-pack skip remembered in settings
- **Settings → General** — Toggle prompt, default backup parent folder, **Back up open project now**, reset skip list

### Bug reports & support

- **BugReportDialog** — Title bar, About, and `ErrorBoundary` entry points
- **Debug bundle (schema v2)** — Project/graph context, area hints, steps/expected/actual, redacted local paths, session snapshot JSON copied before opening GitHub
- **Attachments** — Capture preview screenshot; attach files; paths listed in bundle for drag-and-drop onto GitHub issues
- **GitHub** — Issue templates (bug, feature, alpha feedback, docs, question) on [McCal-Codes/TerraNova](https://github.com/McCal-Codes/TerraNova); Windows issue URL preserves query parameters

### Features carried forward (since 0.1.7)

- **Atmosphere stack** — Simple/Advanced weather and environment editors, shared preview hour, biome atmosphere tab
- **Preview evaluation** — 2D/3D/Voxel/world modes, shape SDF preview, cave cutaway + section profile, adaptive DPR
- **Pack wizard** foundation — Simple + Advanced modes, bundled templates, atmosphere import
- **CI** — GitHub Actions mirror `pnpm validate`; bridge-save, terranova-bridge, and bridge-plugin jobs

### Bug fixes

- **Material:Constant** — Prefixed material nodes use the block ID editor (not Tint Constant)
- **CurveMapper export** — Single-input density types map **Input** → Hytale **`Inputs[]`**
- **Curve validation** — Wired **Curve** port or inline curve satisfies required field
- **BaseHeight & CurveMapper preview** — Terrain anchor vs curve remap copy; inline `Curve` respected; no misleading remapper thumbnails
- **Diagnostics counts** — Context strip and Issues badge use consistent severity normalization
- **Frame diagnostics** — Frames/comments no longer flagged as false “unreachable (dead node)” warnings
- **Biome validation** — Fewer false positives for custom environment references in atmosphere providers
- **Graph import** — Annotation routing, frame scaling, and density section node handling improvements

### Performance

- **Diagnostics** — `useShallow` store subscriptions reduce spurious graph analysis re-runs
- **Build** — Vite manual chunks for lazy-loaded dialogs and preview modules
- **Compare view** — Deferred WebGL mount for secondary 3D panes

### Documentation & packaging

- **docs/BETA_TESTING.md** — Closed-alpha tester guide (platform matrix, first-run, pack backup, signing)
- **CONTRIBUTING.md** — Verification gate, semver tag conventions (`v0.1.8-alpha.N`), McCal-only commit hooks
- **In-app docs** — Bridge reference, cave preview, CurveMapper/BaseHeight copy, 2D topo context guide
- **Release automation** — `v*` annotated tags, draft prerelease, CHANGELOG-driven release notes, signed updater on McCal-Codes

### Known alpha limitations

- **Prerelease tag** — `v0.1.8-alpha.1` is marked prerelease and not “Latest”; stable `v0.1.5` remains Latest until a stable cut
- **macOS Gatekeeper** — App is not Apple-notarized; use Right-click → Open on first launch
- **Bridge** — Not in the first closed-alpha test plan; export and test in-game first
- **Bug reports** — Public on GitHub; bundles include redacted paths — review before attaching extra files

## [0.1.7-pre.2] — 2026-03-18

### Features

- **Resizable frames and comments** — Frame and comment nodes can now be resized by dragging their edges; size is saved with the node
- **Custom node labels** — You can now give any node a custom name from the properties panel; the original type shows as a subtitle underneath
- **Node lock** — Lock a node in place from the properties panel or right-click menu so it can't be accidentally moved; shows a `●` in the node header when locked

### Quality of Life

- **Align / Distribute menu** — Right-click menu now has a proper Align / Distribute submenu with an icon grid for all 6 align and 2 distribute actions
- **Select Same Type** — New right-click option to select all nodes of the same type at once
- **Cleaner context menu for frames and comments** — Graph-only options like Group, Select Upstream, and Set as Root are hidden for annotation nodes since they don't apply
- **Note field** — Nodes with a `_comment` field now show it as a readable and editable amber note block in the properties panel
- **Properties panel improvements**
  - Node type name now has a colour strip on the left matching its category
  - Custom label input is now visibly styled as an editable field
  - Node ID row has a subtle pill background
  - Fields are spaced tighter for a cleaner look
- **Field improvements**
  - Vector X/Y/Z axis labels are now colour coded red, green, blue
  - Colour picker no longer shows a redundant swatch next to itself
  - Toggle switch fixed to the correct size and animation

### Bug Fixes

- Fixed a stale closure bug in field change handling where the debounce timer could call an old version of the commit function
- Fixed wheel event listener not cleaning up correctly on the editor canvas
- Fixed material field trying to update state after the component unmounts
- Fixed context menu event listeners re-attaching on every render instead of once
- Fixed snippet placement not showing an error if something went wrong
- Fixed several unhandled promise rejections in clipboard writes and node deletion

## [0.1.7-pre.0] — 2026-03-16

### Documentation

- **New terrain guide series** — Three new guides covering terrain by outcome rather than by node type: basic types (12 recipes), advanced techniques (8 recipes), and expert topics including optimization, graph cost modelling, and a preview vs. runtime gap reference
- **Preview gap warnings** — Added callouts throughout the guides for nodes that return `0.0` in the preview evaluator (`GradientWarp`, `VectorWarp`, `BaseHeight`, `CellWallDistance`, `Terrain`, `Imported`) so users know to test them in-game
- **Troubleshooting section** — New preview vs. runtime table in `troubleshooting.md` with per-node workarounds for all six zero-returning nodes
- **Reference corrections** — Fixed missing material provider types, added full `MaterialProvider.Context` field table, block rotation reference, and reorganized Prop Types into Core / Compositional / Legacy
- **Biome system corrections** — Fixed wrong JSON field names (`Frequency` → `Scale`), added missing `FloatingFunctionNodes` and Export/Import sections, fixed provider type names, and added prop runtime stage ordering
- **Cross-references** — Wired all new guides into the existing `README`, `node-combinations`, `terrain-and-caves`, and `troubleshooting` pages

---

## [1.5.9] — 2026-03-14 — McCal's QoL

### Features

- **Hytale-accurate tint workflow** — DensityDelimited tint bands now preserve Hytale-style Range values, write `Tint.Type: "Constant"` on export, and inject a valid default density node when missing
- **Dedicated weather editor** — Weather JSON files open into a preview-driven editor with save support, sampled track summaries, and collapsible preview drawers
- **Dedicated environment editor** — Environment JSON files open into a forecast-focused editor with current-hour controls, hourly weather editing, and direct links to linked weather files
- **Simple Controls and In-Depth Controls** — Editors default to a simpler control layer for quick edits while keeping advanced track/tag/raw-field tooling behind an explicit in-depth toggle
- **Collapsible preview drawers** — The preview stack is split into collapsible drawers (24h strip, track preview, sampled values, asset breakdown) so the main scene preview remains visible

### Quality of life

- **Clickable asset file paths** — Environment and weather file references in Atmosphere workflows now open directly in the editor
- **Cleaner editor chrome** — Section headers, simple control cards, and header actions share stronger icon-forward styling for improved clarity
- **Biome browser & validation** — Biome search, richer template entries, material autocomplete, and one-click validation fixes
- **Issue log and tips toggles** — Issue logs and tips can be shown or hidden from compact detail-panel controls

### Bug fixes

- **Environment inheritance handling** — Files that inherit forecasts from parents are no longer treated as broken
- **Guard against update-depth loops** — Asset graph bridge no longer triggers maximum update depth crashes
- **Stable hook order on empty loads** — Editors preserve hook order when loading from empty state to avoid render crashes
- **Tint export stability** — Edited tint bands now round-trip with stable delimiter IDs and consistent export fields

### Known Limitations

- **Graph mode disabled** — Weather/environment graph routes (Hytale-native provider graph) remain disabled in this release
- **Dev HMR adjustments** — React Fast Refresh was temporarily disabled in development to avoid HMR issues; hot-reload behavior may differ until refactors are applied
- **Large asset cache** — Hytale asset cache can reach multiple GB; ensure disk space before syncing and monitor in the Sync modal
- **Dev warnings** — Some TypeScript/dev-only warnings and edge cases may still appear; run the full typecheck (pnpm exec tsc --noEmit) during release validation

## [0.1.5] — 2026-02-16

### Added

- **Node Interjection** — Drag nodes from the palette or canvas onto existing wires to insert them in-between. Wires highlight with an animated turquoise dashed stroke on hover, nodes snap to the midpoint between source and target, and downstream nodes automatically push apart to maintain proper spacing. Works in both LR and RL flow directions as a single undo step (Closes [#20])
- **Angle Density Evaluator** — New Angle density node that computes the angle (0–180°) between the sample position and a reference vector using dot product, with IsAxis flag for bidirectional symmetry mirroring ([#36])
- **Manual Curve Interactive Sliders** — Range sliders beneath Manual Curve point In/Out number inputs with default [-2, 2] range while number inputs accept any value for manual override beyond slider bounds ([#42])
- **FieldFunction Delimiter Nodes** — Standalone FieldFunction MaterialProviders with Delimiters are now fully supported in the import/export pipeline and rendered as dedicated graph nodes with editable From/To delimiter ranges and add/remove controls ([#37], Closes [#30])
- **Manual Curve Static Bounds** — Preview bounds are computed once on initial data load instead of recomputing on every point change. Compact mode continues to auto-fit, presets reset bounds to [0,1], and switching nodes forces a remount so bounds recompute ([#41], Closes [#22])

### Fixed

- **3D Point Node Display** — Vector:Constant nodes imported from Hytale Point3D format now display correctly as "3D Point" instead of "Constant" in node headers, PropertyPanel, and NodePalette search ([#32], Resolves [#29])
- **RangeDouble Property Fields** — RangeDouble fields are now editable in the property panel instead of displaying as read-only ([#31])
- **Angle Density Input Ports** — Added missing Vector input port to the Angle density node with meaningful defaults and correct round-trip export ([#34], Closes [#28])
- **Manual Curve PositionsCellNoise Import** — Manual curves now import correctly for PositionsCellNoise nodes by normalizing both Hytale format variants into a unified internal field ([#35])
- **Graph Flow Direction Edges** — Replaced `setTimeout` with double `requestAnimationFrame` for handle position updates when changing graph flow direction, ensuring edges route to correct connection points ([#47], Fixes [#44])
- **Hardware Detection** — Removed hardcoded 16 GB RAM cap so the slider respects actual system memory, added native GPU detection via Tauri command with platform-specific implementations (nvidia-smi/sysfs/lspci on Linux, PowerShell/registry on Windows, system_profiler on macOS), and fixed incorrect VRAM estimates for RX 7700 XT, RX 7600, RTX 4060, and RTX 4090 ([#46], Closes [#21], [#25])
- **Density Evaluator Bugs** — Fixed Anchor (evaluates at origin), CellWallDistance (returns 0 fallback), YSampled (reads YProvider handle), SwitchState (returns State field), and Shell (computes SDF from InnerRadius/OuterRadius). Also fixed VectorWarp handle registry name and added GradientWarp WarpScale default

## [0.1.4] — 2026-02-15

### Added

- **Evaluator Overhaul & Schema-Driven Nodes** — Major evaluator rewrite with fixed Shell/YSampled nodes, new MultiMix node, and ingestion of 210+ node definitions from `terranova-bundle.json`. Cross-category connection validation via a 14×14 compatibility matrix, bridge node dual-color headers, drag-target glow/dim suggestions, port tooltips, and fidelity scoring badge
- **Adaptive Voxel Preview** — Auto-fit Y bounds that detect the terrain surface band after the coarse evaluation pass, a "Fit to Content" button that probes the full volume at low resolution, and graph-aware default bounds based on static node type analysis
- **Configuration Dialog** — New Settings > Configuration panel with CPU, GPU, and RAM budget sliders, hardware auto-detection via `sysinfo` crate + WebGL probing, and per-subsystem advanced overrides ([#12])
- **Compound Inputs & Backward Wire Dragging** — Dynamic handle expansion for multi-input nodes (Sum, Product, Min, Max, etc.), backward wire dragging from input ports to QuickAdd dialog, and smart label hiding for generic port names ([#10])
- **Knife Tool** — Cut one or many wires by holding Ctrl+Shift (Cmd+Shift on macOS) and dragging through them, matching Blender/Unreal-style node editor UX ([#17])
- **SVG Export** — Export node graphs as clean, zoomable SVG files via File menu or Ctrl+Shift+G, with scope selection, grid toggle, and presentation/debug modes
- **Accordion Sidebar** — Optional accordion layout as an alternative to the tab bar (Settings > Sidebar), with collapsible drag-to-reorder sections and badge counts

### Fixed

- **Compound Inputs Evaluator** — Fixed density preview producing incorrect terrain values after the compound inputs refactor. The evaluator was hardcoded to read only 2 inputs (`Inputs[0]` and `Inputs[1]`) for Sum, Product, WeightedSum, SmoothMin, SmoothMax, MinFunction, MaxFunction, and AverageFunction nodes — any inputs beyond the first two were silently ignored. All eight compound types now dynamically iterate over all connected inputs
- **CubeMath Type Mismatch** — Fixed the evaluator's `Cube` case targeting the wrong node type; the math cube operation is `CubeMath` in the schema (`Cube` is a shape SDF)
- **Sum Export Path** — Fixed Hytale JSON export producing malformed output for Sum nodes using the new compound handles `Inputs[]` format. The export path now correctly handles both legacy `InputA`/`InputB` and new `Inputs[]` array formats
- **Evaluator Type Coverage** — Added `VectorWarp` and `Shell` to the approximated types set so `getEvalStatus` correctly reports their fidelity instead of claiming full support
- **Windows Preview Worker Compatibility** — Fixed density/volume preview showing flat terrain on Windows and production builds. Configured Vite to emit ES module workers matching the `{ type: "module" }` constructor, added `blob:` and `worker-src` CSP directives for WebView2 compatibility, and added worker error handling with automatic main-thread fallback and 30-second timeout
- **Auto-Updater Relaunch** — Overhauled platform-specific relaunch logic with macOS bundle re-signing, Linux execute permission fix, and update loop prevention via localStorage version check
- **SVG 1.1 Compliance** — Replaced rgba(), feDropShadow, 8-digit hex colors, and duplicate XML attributes in exported SVGs for strict parser compatibility (macOS Preview, Inkscape)
- **Undo History Noise** — Node move operations removed from undo history; slider drags now produce exactly one entry on blur instead of spamming during drag

### Changed

- Default world height updated from 256 to 320 to match Hytale's actual limit
- Voxel resolution slider extended to 256 with free typing beyond
- SliderField supports overflow input values beyond the slider range

## [0.1.3] — 2026-02-14

### Added

- **Auto-Updater** — App checks GitHub Releases on launch, notifies in the StatusBar, and applies updates on restart ([#7])
- **Updates Section in Settings** — Current version display, manual "Check for updates" button with feedback toast, and persistent auto-check toggle
- **Dynamic Version Display** — StatusBar now shows live version via `getVersion()` instead of hardcoded `v0.1.0`
- **GitHub Templates** — Issue templates (bug report, feature request) and pull request template
- **Code of Conduct** — `CODE_OF_CONDUCT.md` added to the repository
- **Design System Reference** — `docs/planning/DESIGN_SYSTEMS.md` documenting the app's visual design system

### Fixed

- **Material Tab Crash** — Opening a blank/void template project no longer crashes the Material tab; guard added against missing material sections ([#6])
- **SimplexNoise2D Settings** — Noise parameters (frequency, amplitude, etc.) now properly propagate to the evaluator and preview ([#8])
- **CI Version Sync** — App version now syncs from the git tag during CI release builds (was always `0.1.0` regardless of release tag)
- **BiomeRangeEditor Redesign** — Overhauled with improved UX, better range management, and cleaner layout

### Changed

- **README.md Overhauled** — Updated screenshots, installation guide, and corrected license to LGPL-2.1
- **Tauri Dependencies Updated** — All `@tauri-apps` npm packages bumped to latest versions
- **Docs Consolidated** — Roadmap and planning documents consolidated and updated; changelog moved to `docs/`

## [0.1.2] — 2026-02-13

Patch release fixing render crashes when opening biome files containing node fields with object values.

### Fixed

- **React Error #31 Crash** — Opening biome files with noise or other nodes containing object-typed field values (e.g. `{x, y, z}` coordinates) caused the editor to crash with "Objects are not valid as a React child" ([#3])
  - Added `safeDisplay` utility that safely converts any field value to a renderable string, applied across all 20 node component files
  - Object values are now JSON-stringified; scalars (numbers, strings) render as before

### Added

- **Node-Level Error Boundary** — `NodeBodyBoundary` inside `BaseNode` catches render errors at the individual node level
  - A single node with bad data now shows an inline error message instead of crashing the entire editor

## [0.1.1] — 2026-02-13

Bug fix release addressing a critical Windows issue where opening biome files caused the entire app to go gray/blank.

### Fixed

- **Windows Biome Gray Screen** — Opening a biome JSON file from the sidebar caused the entire UI to crash to a blank gray screen on Windows ([#2])
  - `isBiomeFile()` path fallback now checks both `/biomes/` and `\biomes\` separators
  - WorldStructure sibling path construction now normalizes backslashes to forward slashes before building the path

### Added

- **Error Boundary** — React `ErrorBoundary` wrapping the main editor panel (`PanelLayout`)
  - If a component throws during render, the crash is contained to the editor area — toolbar and status bar remain visible
  - Displays the error message with a "Try Again" button to recover without restarting the app
- **Blank Project Template** — New project dialog now includes a Blank Project option that scaffolds a minimal `HytaleGenerator` directory structure ([#1])

## [0.1.0] — 2026-02-13

Initial public release. Visual biome editor and terrain designer for Hytale World Generation V2.

Built over 85 commits (Feb 6–13, 2026) in the private TerraNovaDev repository before open-sourcing.

### Core Architecture

- Tauri v2 + React + TypeScript desktop application
- React Flow–based node graph engine with custom node rendering
- Zustand state management with persistent undo/redo history
- File I/O with Tauri filesystem APIs, project save/load, and file caching
- Unsaved changes confirmation dialog with Tauri close guard

### Node System

- 50+ Hytale V2 node types across all categories:
  - **Density** — Noise generators (SimplexNoise, CellNoise2D/3D, etc.), math operations (Add, Multiply, Clamp, Blend, Abs, Negate, etc.), shape SDFs
  - **Curve** — Manual editable curves, computed curve types (SquareBump, InverseLerp, etc.)
  - **Material** — Material assignment, layer stacks, SpaceAndDepth specifications
  - **Pattern** — Stripe, checker, gradient patterns
  - **Position** — Position providers, CellNoise-based placement, Point3D/vector nodes
  - **Prop** — Prop placement rules, model references
  - **Scanner** — Column scanner, surface scanner nodes
  - **Vector** — Vector math operations
  - **Environment** — Sky, lighting, fog configuration
  - **Assignment** — Biome assignment and output designation
- Subcategory coloring and palette grouping for density nodes
- Root graph node system with visual dock indicator

### Biome Editor

- Multi-section tabbed editing for biome files (terrain, materials, props, environment)
- NoiseRange editor for biome boundary configuration
- Biome range management supporting 5+ biome entries
- Rich dashboard with material layers overview and prop summary

### Curve Editor

- Interactive canvas for Manual curve types with drag-to-edit control points
- Read-only computed curve previews for all built-in types
- Float precision fixes, crosshair overlay, snap-to-grid, interpolation modes, presets
- Mini curve previews in node bodies and property panel
- Editable curve point list with manual coordinate entry

### Material System

- Interactive material layer stack editor
- Full V2 SpaceAndDepth specification support
- Material graph evaluator for density-based material assignment

### Preview Engine

- Density evaluator supporting the full node graph
- Live 2D preview with configurable colormaps and user-controlled bounds
- 3D voxel preview engine with GPU resource management
- Per-node inline density thumbnails
- Diagnostics overlay and image export
- Prop placement visualizer — 2D canvas preview for position providers

### Property Panel

- Slider, toggle, vector, and array field editors
- Input validation and constraint enforcement
- Field descriptions and inline documentation
- Help mode with expanded tips for every field
- Status badges for evaluator completeness

### Import & Export

- Bidirectional Hytale JSON translation layer — import real biome files and export back
- Prefab import/export fidelity with position provider visualization
- Round-trip support preserving all fields through import → edit → export
- CLI export script for batch processing

### Templates

- **Forest Hills** — Starter biome with documented V2 format findings
- **Eldritch Spirelands** — Complex multi-layer biome with full translation layer
- **Shattered Archipelago** — Island terrain with CLI export integration
- **Blank Project** — Empty project with minimal HytaleGenerator structure
- **Quick Start** — Responsive template cards on the home screen
- Snippet templates for common node patterns
- Templates bundled as resources for production builds

### Home Screen

- Recent projects list with quick reopen
- Template browser with visual cards
- Close project to return to home
- Visual polish and responsive layout

### Graph Features

- Auto-layout with dagre algorithm, toolbar buttons, and optional layout on file open
- Configurable graph flow direction (left-to-right / right-to-left)
- Bidirectional wire path highlighting with edge hover and input port tracing
- Copy/paste nodes across the graph
- Root node designation with visual feedback
- Centralized keybinding system with configurable shortcuts
- Multi-node selection with context menu actions
- Cursor-tracking quick-add search panel
- Snap-to-grid and alignment tools
- Extended zoom range with scroll-to-zoom
- Replace-on-connect behavior for single-input ports
- Connection validation and cycle detection
- Node visual overhaul — handle positioning, depth styling, edge routing

### UX & Visual Design

- Complete visual redesign with earth/terrain color theme
- Custom app icon
- Per-tab bookmarks and per-file bookmark persistence
- Descriptive history labels with per-section undo history
- Floating view switcher and collapsible preview controls
- Context menus throughout the application
- Toast notifications for user feedback
- Minimap navigation

### Settings

- Worldgen `Settings.json` editor with full editing support
- Keyboard shortcuts dialog
- Configurable editor preferences and layout defaults

### CI/CD

- GitHub Actions release workflow
- Windows NSIS installer build
- macOS DMG builds (Apple Silicon + Intel)
- Linux builds (`.deb` + `.AppImage` + `.rpm`)
- pnpm lockfile for reproducible CI installs

### Testing

- 298+ tests covering:
  - Import/export round-trip fidelity
  - Node validation and constraint enforcement
  - Language system end-to-end
  - BiomeRangeEditor and NoiseRange components
  - BlendCurve round-trip accuracy

### Performance

- Comprehensive optimization audit across rendering, state management, bundle size, and preview systems
- GPU resource leak prevention in voxel preview
- Debounced undo history to reduce state churn

---

[0.1.7-pre.3]: https://github.com/HyperSystems-Development/TerraNova/releases/tag/v0.1.7-pre.3
[0.1.7-pre.2]: https://github.com/HyperSystems-Development/TerraNova/releases/tag/v0.1.7-pre.2
[0.1.7-pre.0]: https://github.com/HyperSystems-Development/TerraNova/releases/tag/v0.1.7-pre.0
[1.5.9]: https://github.com/HyperSystems-Development/TerraNova/releases/tag/v1.5.9
[0.1.5]: https://github.com/HyperSystems-Development/TerraNova/releases/tag/v0.1.5
[0.1.4]: https://github.com/HyperSystems-Development/TerraNova/releases/tag/v0.1.4
[0.1.3]: https://github.com/HyperSystems-Development/TerraNova/releases/tag/v0.1.3
[0.1.2]: https://github.com/HyperSystems-Development/TerraNova/releases/tag/v0.1.2
[0.1.1]: https://github.com/HyperSystems-Development/TerraNova/releases/tag/v0.1.1
[0.1.0]: https://github.com/HyperSystems-Development/TerraNova/releases/tag/v0.1.0
[#1]: https://github.com/HyperSystems-Development/TerraNova/pull/1
[#2]: https://github.com/HyperSystems-Development/TerraNova/pull/2
[#3]: https://github.com/HyperSystems-Development/TerraNova/pull/3
[#6]: https://github.com/HyperSystems-Development/TerraNova/pull/6
[#7]: https://github.com/HyperSystems-Development/TerraNova/pull/7
[#8]: https://github.com/HyperSystems-Development/TerraNova/pull/8
[#10]: https://github.com/HyperSystems-Development/TerraNova/pull/10
[#12]: https://github.com/HyperSystems-Development/TerraNova/pull/12
