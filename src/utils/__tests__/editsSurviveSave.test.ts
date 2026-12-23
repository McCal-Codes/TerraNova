/**
 * Changes one setting or one connection at a time and saves, across every node
 * type: first on a node fresh from the palette, then on the game's own files
 * when they are synced. A save has to keep the edit, and change nothing else.
 *
 * Edits that do not come back exactly are listed below with the reason. A new
 * one fails the test; so does a listed one that starts working, so the lists
 * stay true.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { resolveHytaleCacheRoot } from "@/dev/hytalePreviewSmokeLoader";
import { getAllNodeTypes } from "@/schema/schemaLoader";
import { findEditProblems, openGameFile, openPaletteNode, type EditProblem, type OpenFile } from "@/test/editCheck";

const ONE_SETTING_THREE_VALUES = "by design: one resolution is saved as the three scales of the mesh";
const SAVED_AS_SUM = "by design: the game's node has no offset, so one is saved as a Sum around it";
const NOT_IN_GAME = "by design: the game has no step size and scans every block";
const SAVED_TWICE =
  "open: a palette node carries this setting under the editor's name and the game's, and the save reads the editor's";

/** On a node fresh from the palette. */
const KNOWN_ON_PALETTE_NODES: Record<string, string> = {
  "also changed: AmplitudeConstant.Offset": SAVED_AS_SUM,
  "also changed: Position:Mesh2D.Resolution": ONE_SETTING_THREE_VALUES,
  "lost: Scanner:ColumnLinear.StepSize": NOT_IN_GAME,
  "lost: Prop:Prefab.MoldingDirection": "the check has no second real choice to switch to, and a made-up one is dropped",
  "lost: Normalizer.FromMin": SAVED_TWICE,
  "lost: Normalizer.FromMax": SAVED_TWICE,
  "lost: Normalizer.ToMin": SAVED_TWICE,
  "lost: Normalizer.ToMax": SAVED_TWICE,
  "lost: Scale.ScaleX": SAVED_TWICE,
  "lost: Scale.ScaleY": SAVED_TWICE,
  "lost: Scale.ScaleZ": SAVED_TWICE,
  "lost: Slider.SlideX": SAVED_TWICE,
  "lost: Slider.SlideY": SAVED_TWICE,
  "lost: Slider.SlideZ": SAVED_TWICE,
  "lost: Plane.PlaneNormal.#": SAVED_TWICE,
  "lost: Prop:Box.Range.#": SAVED_TWICE,
  "lost: Scanner:ColumnLinear.MinY": SAVED_TWICE,
  "lost: Scanner:ColumnLinear.MaxY": SAVED_TWICE,
};

const SAVED_AS_SCALE = "by design: a frequency is saved as the scale the game reads, 1 / frequency";

/** On the game's files. Which of these show up depends on the game version that is synced. */
const KNOWN_ON_GAME_FILES: Record<string, string> = {
  "also changed: AmplitudeConstant.Offset": SAVED_AS_SUM,
  "also changed: Position:Mesh2D.Resolution": ONE_SETTING_THREE_VALUES,
  "lost: Scanner:ColumnLinear.StepSize": NOT_IN_GAME,
  "lost: Prop:Prefab.MoldingDirection": "the choices the check switches between differ only in letter case",
  "lost: Prop:Box.BoxBlockType": "not looked into: only the game's Runtime_Defect test file has this field",
  "other value: SimplexNoise2D.Frequency": SAVED_AS_SCALE,
  "other value: SimplexNoise3D.Frequency": SAVED_AS_SCALE,
  "other value: SimplexRidgeNoise2D.Frequency": SAVED_AS_SCALE,
  "other value: SimplexRidgeNoise3D.Frequency": SAVED_AS_SCALE,
  "other value: CellNoise2D.Frequency": SAVED_AS_SCALE,
  "other value: CellNoise3D.Frequency": SAVED_AS_SCALE,
  "also changed: PositionsCellNoise.ReturnType": "by design: another return type drops the settings of the old one",
  "other value: PositionsCellNoise.ReturnTypeData": "the editor's own copy of the return type, swapped whole",
};

/** One entry per kind of problem, with the first edit that showed it. */
function firstOfEachKind(problems: EditProblem[]): Record<string, string> {
  const first: Record<string, string> = {};
  for (const problem of problems) first[`${problem.kind}: ${problem.place}`] ??= problem.detail;
  return first;
}

it("a save keeps every edit to a node fresh from the palette", () => {
  const { problems, places } = findEditProblems(getAllNodeTypes().map(openPaletteNode));
  expect(places).toBeGreaterThan(400);
  expect(Object.keys(firstOfEachKind(problems)).sort()).toEqual(Object.keys(KNOWN_ON_PALETTE_NODES).sort());
});

const GENERATOR_DIR = "Server/HytaleGenerator";
const cacheRoot = resolveHytaleCacheRoot();

function jsonFilesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) return jsonFilesUnder(file);
      return entry.name.endsWith(".json") ? [file] : [];
    });
}

describe.skipIf(!cacheRoot)("with the game's files synced", () => {
  it("a save keeps every edit to the game's files", () => {
    const files: OpenFile[] = [];
    for (const file of jsonFilesUnder(path.join(cacheRoot!, ...GENERATOR_DIR.split("/")))) {
      const opened = openGameFile(path.basename(file), JSON.parse(readFileSync(file, "utf8")));
      if (opened) files.push(opened);
    }
    expect(files.length).toBeGreaterThan(0);

    const found = firstOfEachKind(findEditProblems(files).problems);
    const unknown = Object.fromEntries(Object.entries(found).filter(([key]) => !(key in KNOWN_ON_GAME_FILES)));
    expect(unknown).toEqual({});
  }, 120_000);
});
