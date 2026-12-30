/**
 * Import transformer: Hytale native JSON → TerraNova internal format.
 *
 * Reverses all structural transformations performed by internalToHytale.ts:
 * type renames, Inputs[]→named handles, field renames, $NodeId stripping, etc.
 */

import { DEFAULT_WORLD_HEIGHT } from "@/constants";
import { HYTALE_ARRAY_TO_NAMED } from "./translationMaps";
import { plainMaterialName } from "./plainMaterial";
import { getSchemaCategory } from "@/schema/schemaLoader";
import { AssetCategory } from "@/schema/types";

// ---------------------------------------------------------------------------
// Type name mapping (V2/Hytale → internal)
// ---------------------------------------------------------------------------
// Internal type names now match V2 names, so V2 types from Hytale JSON pass
// through unchanged via the ?? fallback. This map is empty — no reverse
// mapping is needed.
const HYTALE_TO_INTERNAL_TYPES: Record<string, string> = {};

// ---------------------------------------------------------------------------
// Clamp/SmoothClamp field renames (import direction only)
// ---------------------------------------------------------------------------
// Internal now uses V2 field names (WallA/WallB) directly, so no reverse
// mapping is needed. The map is kept empty for backward compatibility paths.
const CLAMP_FIELD_REVERSE: Record<string, string> = {};

// ---------------------------------------------------------------------------
// Normalizer field nesting (V2 flat fields ↔ internal nested SourceRange/TargetRange)
// ---------------------------------------------------------------------------

const NORMALIZER_FIELDS = {
  nested: {
    SourceRange: { Min: "FromMin", Max: "FromMax" },
    TargetRange: { Min: "ToMin", Max: "ToMax" },
  },
};

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

// interface V2Asset {
//   Type: string;
//   [key: string]: unknown;
// }

interface ImportContext {
  parentField?: string;
  category?: string;
  /** Collected $NodeEditorMetadata from root, if any */
  metadata?: Record<string, unknown>;
}

const SCHEMA_CATEGORY_TO_IMPORT_CATEGORY: Partial<Record<AssetCategory, string>> = {
  [AssetCategory.Curve]: "curve",
  [AssetCategory.MaterialProvider]: "material",
  [AssetCategory.Pattern]: "pattern",
  [AssetCategory.PositionProvider]: "position",
  [AssetCategory.Prop]: "prop",
  [AssetCategory.Scanner]: "scanner",
  [AssetCategory.Assignment]: "assignment",
  [AssetCategory.VectorProvider]: "vector",
  [AssetCategory.EnvironmentProvider]: "environment",
  [AssetCategory.TintProvider]: "tint",
  [AssetCategory.BlockMask]: "blockMask",
  [AssetCategory.Directionality]: "directionality",
  [AssetCategory.PropDistribution]: "propdistribution",
  [AssetCategory.Condition]: "condition",
  [AssetCategory.Layer]: "layer",
  [AssetCategory.PointGenerator]: "pointgenerator",
  [AssetCategory.Terrain]: "terrain",
  [AssetCategory.CaveGenerator]: "cavegenerator",
  [AssetCategory.Generator]: "generator",
  [AssetCategory.Biome]: "biome",
  [AssetCategory.WorldStructure]: "worldstructure",
};

/** Prop types that need prop-specific field transforms when imported without parent context. */
const HYTALE_TYPE_IMPORT_CATEGORY: Record<string, string> = {
  Column: "prop",
  Prefab: "prop",
  Box: "prop",
};

const NON_DENSITY_BARE_SCHEMA_TYPES = new Set([
  "AlwaysTrueCondition",
  "AndCondition",
  "EqualsCondition",
  "GreaterThanCondition",
  "NotCondition",
  "OrCondition",
  "SmallerThanCondition",
  "ConstantThickness",
  "NoiseThickness",
  "RangeThickness",
  "WeightedThickness",
  "BiomeAsset",
  "DAOTerrain",
  "HytaleGenerator",
  "NoiseRange",
  "WorldStructureAsset",
  "WorldStructureNoiseRange",
]);

/** Shape of a comment entry from Hytale's $NodeEditorMetadata.$Comments */
export interface HytaleComment {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Shape of a group (frame) entry from Hytale's $NodeEditorMetadata.$Groups */
export interface HytaleGroup {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Side-channel storage for import metadata */
export interface ImportMetadata {
  nodeEditorMetadata?: Record<string, unknown>;
  /** Node positions keyed by $NodeId, from $NodeEditorMetadata.$Nodes */
  nodePositions: Record<string, { x: number; y: number }>;
  /** Parsed comments from $NodeEditorMetadata.$Comments */
  hytaleComments: HytaleComment[];
  /** Parsed groups (frames) from $NodeEditorMetadata.$Groups */
  hytaleGroups: HytaleGroup[];
  comments: Record<string, string>;
  nodeIds: Record<string, string>;
}

/**
 * Parse $NodeEditorMetadata into structured position, comment, and group data.
 */
export function parseNodeEditorMetadata(raw: Record<string, unknown>): {
  nodePositions: Record<string, { x: number; y: number }>;
  hytaleComments: HytaleComment[];
  hytaleGroups: HytaleGroup[];
} {
  const nodePositions: Record<string, { x: number; y: number }> = {};
  const hytaleComments: HytaleComment[] = [];
  const hytaleGroups: HytaleGroup[] = [];

  const $Nodes = raw["$Nodes"] as Record<string, unknown> | undefined;
  if ($Nodes && typeof $Nodes === "object") {
    for (const [nodeId, nodeData] of Object.entries($Nodes)) {
      if (!nodeData || typeof nodeData !== "object") continue;
      const nd = nodeData as Record<string, unknown>;
      const pos = nd["$Position"] as Record<string, unknown> | undefined;
      if (pos) {
        nodePositions[nodeId] = {
          x: (pos["$x"] as number) ?? 0,
          y: (pos["$y"] as number) ?? 0,
        };
      }
    }
  }

  // Legacy fallback: older TerraNova versions stored positions under "Positions"
  // with direct {x, y} values instead of the $Position/$x/$y nesting.
  if (Object.keys(nodePositions).length === 0) {
    const legacy = raw["Positions"] as Record<string, unknown> | undefined;
    if (legacy && typeof legacy === "object") {
      for (const [nodeId, posData] of Object.entries(legacy)) {
        if (!posData || typeof posData !== "object") continue;
        const pos = posData as Record<string, unknown>;
        nodePositions[nodeId] = {
          x: (pos["x"] as number) ?? (pos["$x"] as number) ?? 0,
          y: (pos["y"] as number) ?? (pos["$y"] as number) ?? 0,
        };
      }
    }
  }

  const $Comments = raw["$Comments"] as unknown[] | undefined;
  if (Array.isArray($Comments)) {
    for (const c of $Comments) {
      if (!c || typeof c !== "object") continue;
      const comment = c as Record<string, unknown>;
      const pos = comment["$Position"] as Record<string, unknown> | undefined;
      hytaleComments.push({
        text: (comment["$Text"] as string) ?? (comment["$text"] as string) ?? "",
        x: (pos?.["$x"] as number) ?? 0,
        y: (pos?.["$y"] as number) ?? 0,
        width: (comment["$Width"] as number) ?? (comment["$width"] as number) ?? 200,
        height: (comment["$Height"] as number) ?? (comment["$height"] as number) ?? 80,
      });
    }
  }

  const $Groups = raw["$Groups"] as unknown[] | undefined;
  if (Array.isArray($Groups)) {
    for (const g of $Groups) {
      if (!g || typeof g !== "object") continue;
      const group = g as Record<string, unknown>;
      const pos = group["$Position"] as Record<string, unknown> | undefined;
      hytaleGroups.push({
        name: (group["$name"] as string) ?? "",
        x: (pos?.["$x"] as number) ?? 0,
        y: (pos?.["$y"] as number) ?? 0,
        width: (group["$width"] as number) ?? 400,
        height: (group["$height"] as number) ?? 300,
      });
    }
  }

  return { nodePositions, hytaleComments, hytaleGroups };
}

/** McCal-style assignments often put $Comments/$Groups on the root without $NodeEditorMetadata. */
function mergeRootEditorAnnotations(
  json: Record<string, unknown>,
  metadata: ImportMetadata,
): void {
  if ("$NodeEditorMetadata" in json) return;
  const pseudo: Record<string, unknown> = {};
  for (const key of ["$Comments", "$Groups", "$Nodes"] as const) {
    if (key in json) pseudo[key] = json[key];
  }
  if (Object.keys(pseudo).length === 0) return;
  const parsed = parseNodeEditorMetadata(pseudo);
  metadata.hytaleComments = parsed.hytaleComments;
  metadata.hytaleGroups = parsed.hytaleGroups;
  metadata.nodePositions = { ...metadata.nodePositions, ...parsed.nodePositions };
}

// ---------------------------------------------------------------------------
// Format detection
// ---------------------------------------------------------------------------

/** Detect whether a JSON object is in Hytale native format (has $NodeId). */
export function isHytaleNativeFormat(json: unknown): boolean {
  return typeof json === "object" && json !== null && "$NodeId" in (json as Record<string, unknown>);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// function stripCategoryPrefix(type: string): string {
//   const idx = type.indexOf(":");
//   return idx >= 0 ? type.substring(idx + 1) : type;
// }

// ---------------------------------------------------------------------------
// Per-type field reverse transformers
// ---------------------------------------------------------------------------

function reverseNoiseFields(
  asset: Record<string, unknown>,
  hytaleType: string,
): Record<string, unknown> {
  const result = { ...asset };

  // One Frequency can only stand for equal scales. Different ones stay as they are.
  const scales = ["ScaleX", "ScaleXZ", "ScaleY", "ScaleZ"].filter((name) => name in result).map((name) => result[name]);
  const sameScales = new Set(scales).size <= 1;

  // Scale → Frequency (inverse) for 2D
  if ("Scale" in result && (hytaleType === "SimplexNoise2D" || hytaleType === "CellNoise2D")) {
    const scale = result.Scale as number;
    result.Frequency = scale !== 0 ? 1 / scale : 1;
    delete result.Scale;
  }

  // ScaleXZ + ScaleY → Frequency for SimplexNoise3D
  if (sameScales && "ScaleXZ" in result && hytaleType === "SimplexNoise3D") {
    const scale = result.ScaleXZ as number;
    result.Frequency = scale !== 0 ? 1 / scale : 1;
    delete result.ScaleXZ;
    delete result.ScaleY;
  }

  // ScaleX + ScaleZ → Frequency for CellNoise2D
  if (sameScales && "ScaleX" in result && hytaleType === "CellNoise2D") {
    const scale = result.ScaleX as number;
    result.Frequency = scale !== 0 ? 1 / scale : 1;
    delete result.ScaleX;
    delete result.ScaleZ;
  }

  // ScaleX + ScaleY + ScaleZ → Frequency for CellNoise3D
  if (sameScales && "ScaleX" in result && hytaleType === "CellNoise3D") {
    const scale = result.ScaleX as number;
    result.Frequency = scale !== 0 ? 1 / scale : 1;
    delete result.ScaleX;
    delete result.ScaleY;
    delete result.ScaleZ;
  }

  // Persistence → Gain
  if ("Persistence" in result) {
    result.Gain = result.Persistence;
    delete result.Persistence;
  }

  // Seed: string → number (if it parses as a number, keep as string for new format)
  // Actually, keep as string since we're updating defaults to string
  // But for backwards compat, leave as-is

  return result;
}

function reverseClampFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  for (const [hytale, internal] of Object.entries(CLAMP_FIELD_REVERSE)) {
    if (hytale in result) {
      result[internal] = result[hytale];
      delete result[hytale];
    }
  }
  return result;
}

function reverseSmoothFields(
  asset: Record<string, unknown>,
  hytaleType: string,
): Record<string, unknown> {
  const result = { ...asset };

  if (hytaleType === "SmoothFloor" || hytaleType === "SmoothCeiling") {
    // V2 uses Limit + SmoothRange → internal Threshold + Smoothness
    if ("Limit" in result) {
      result.Threshold = result.Limit;
      delete result.Limit;
    }
    if ("SmoothRange" in result) {
      result.Smoothness = result.SmoothRange;
      delete result.SmoothRange;
    }
  } else {
    // SmoothClamp/SmoothMin/SmoothMax: Range → Smoothness
    if ("Range" in result) {
      result.Smoothness = result.Range;
      delete result.Range;
    }
  }
  return result;
}

function reverseNormalizerFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  const { nested } = NORMALIZER_FIELDS;

  // Rebuild nested objects from flat fields
  for (const [rangeKey, fieldMap] of Object.entries(nested)) {
    const rangeObj: Record<string, number> = {};
    let hasAny = false;
    for (const [subKey, flatKey] of Object.entries(fieldMap)) {
      if (flatKey in result) {
        rangeObj[subKey] = result[flatKey] as number;
        delete result[flatKey];
        hasAny = true;
      }
    }
    if (hasAny) {
      result[rangeKey] = rangeObj;
    }
  }

  return result;
}

function reverseScaleFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  if ("ScaleX" in result && "ScaleY" in result && "ScaleZ" in result) {
    result.Scale = {
      x: result.ScaleX as number,
      y: result.ScaleY as number,
      z: result.ScaleZ as number,
    };
    delete result.ScaleX;
    delete result.ScaleY;
    delete result.ScaleZ;
  }
  return result;
}

function reverseSliderFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  if ("SlideX" in result || "SlideY" in result || "SlideZ" in result) {
    result.Translation = {
      x: (result.SlideX as number) ?? 0,
      y: (result.SlideY as number) ?? 0,
      z: (result.SlideZ as number) ?? 0,
    };
    delete result.SlideX;
    delete result.SlideY;
    delete result.SlideZ;
  }
  return result;
}

function reverseRotatorFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  if ("SpinAngle" in result) {
    result.AngleDegrees = result.SpinAngle;
    delete result.SpinAngle;
  }
  // NewYAxis contains Point3D data — keep it so the recursive field processing
  // can detect it and convert it to a Constant vector child node.
  return result;
}

function reverseFastGradientWarpFields(asset: Record<string, unknown>): Record<string, unknown> {
  // Internal now uses V2 field names (Seed, 2D) directly, so no
  // reverse mapping is needed. Pass through unchanged.
  return { ...asset };
}

function reverseAmplitudeConstantFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  if ("Value" in result) {
    result.Scale = result.Value;
    delete result.Value;
  }
  result.Offset = 0;
  return result;
}

// reversePowFields removed: Pow maps to Pow (identity), Exponent passes through.

function reverseColumnLinearFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  if ("MinY" in result && "MaxY" in result) {
    result.Range = {
      Min: result.MinY as number,
      Max: result.MaxY as number,
    };
    result.StepSize = 1;
    delete result.MinY;
    delete result.MaxY;
  }
  return result;
}

function reversePrefabPropFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  if ("WeightedPrefabPaths" in result && Array.isArray(result.WeightedPrefabPaths)) {
    // Preserve the full array — only strip $NodeId from each entry
    result.WeightedPrefabPaths = (result.WeightedPrefabPaths as Record<string, unknown>[]).map(
      ({ $NodeId: _, ...rest }) => rest,
    );
  }
  return result;
}

function reverseColumnPropFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  if (!("ColumnBlocks" in result) || !Array.isArray(result.ColumnBlocks)) {
    return result;
  }

  const blocks = result.ColumnBlocks as Record<string, unknown>[];
  if (blocks.length === 0) {
    delete result.ColumnBlocks;
    return result;
  }

  const onlyMaterial = blocks.length === 1 ? plainMaterialName(blocks[0].Material) : undefined;
  if (onlyMaterial !== undefined) {
    result.Height = blocks[0].Y ?? 0;
    result.Material = onlyMaterial;
    delete result.ColumnBlocks;
    return result;
  }

  // Height/Material only hold one block that is no more than its name.
  result.ColumnBlocks = blocks.map((block) => {
    const { $NodeId: _, ...rest } = block;
    if (rest.Material && typeof rest.Material === "object") {
      const { $NodeId: _m, ...mat } = rest.Material as Record<string, unknown>;
      return { ...rest, Material: mat };
    }
    return rest;
  });
  delete result.Height;
  delete result.Material;
  return result;
}

function reverseBoxPropFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  if ("Range" in result) {
    result.Size = result.Range;
    delete result.Range;
  }
  result.Material = unwrapMaterial(result.Material);
  if (result.Material === undefined) delete result.Material;
  return result;
}

function reversePositionOffsetFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  if ("OffsetX" in result || "OffsetY" in result || "OffsetZ" in result) {
    // The game reads these older fields only when there is no Offset.
    result.Offset ??= {
      x: (result.OffsetX as number) ?? 0,
      y: (result.OffsetY as number) ?? 0,
      z: (result.OffsetZ as number) ?? 0,
    };
    delete result.OffsetX;
    delete result.OffsetY;
    delete result.OffsetZ;
  }
  return result;
}

/**
 * The editor keeps the mesh's settings on the node itself, with one spacing.
 * The fallbacks are the game's own defaults for a mesh that leaves them out.
 */
function reverseMesh2DPositionFields(asset: Record<string, unknown>): Record<string, unknown> {
  const result = { ...asset };
  if (result.PointGenerator && typeof result.PointGenerator === "object") {
    const pg = result.PointGenerator as Record<string, unknown>;
    const spacing = pg.ScaleX ?? pg.Spacing ?? 40;
    result.Resolution = spacing;
    result.Jitter = pg.Jitter ?? 0.35;
    if (pg.Seed !== undefined) result.Seed = pg.Seed;
    for (const axis of ["ScaleY", "ScaleZ"]) {
      if (pg[axis] !== undefined && pg[axis] !== spacing) result[axis] = pg[axis];
    }
    delete result.PointGenerator;
  }
  return result;
}

/** Converts each layer. The layer list itself is the same in both formats. */
function reverseSpaceAndDepthFields(
  asset: Record<string, unknown>,
  ctx: ImportContext,
  metadata: ImportMetadata,
): Record<string, unknown> {
  return {
    ...asset,
    Layers: (asset.Layers as unknown[]).map((layer) =>
      layer && typeof layer === "object" && "Type" in layer
        ? transformNodeToInternal(layer as Record<string, unknown>, { ...ctx, parentField: "Layers" }, metadata)
        : layer,
    ),
  };
}

/**
 * DensitySelector: each delimiter holds its range and its prop. The props become
 * `Props[]` so they are nodes, the rest of each delimiter stays in `Delimiters`.
 * Delimiters without a prop go last, so the two lists keep the same order.
 */
function reverseDensitySelectorFields(asset: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(asset.Delimiters)) return asset;
  const delimiters = asset.Delimiters as Record<string, unknown>[];
  const withProp = delimiters.filter((delimiter) => delimiter?.Prop);
  const { Delimiters: _, ...result } = asset;
  if (withProp.length > 0) result.Props = withProp.map((delimiter) => delimiter.Prop);
  result.Delimiters = [...withProp, ...delimiters.filter((delimiter) => !delimiter?.Prop)]
    .map((delimiter) => Object.fromEntries(Object.entries(delimiter ?? {}).filter(([key]) => key !== "Prop")));
  return result;
}

/** The inputs of a Cluster prop besides its props. */
const CLUSTER_INPUTS = ["DistanceCurve", "Pattern", "Scanner"];

function reverseClusterPropFields(
  asset: Record<string, unknown>,
  ctx: ImportContext,
  metadata: ImportMetadata,
): Record<string, unknown> {
  const result = { ...asset };
  if ("WeightedProps" in result && result.WeightedProps != null) {
    const wp = result.WeightedProps;
    const props: unknown[] = [];
    const weights = Object.values(wp as Record<string, { Weight?: number } | null>).map((entry) => entry?.Weight ?? 1);
    if (weights.some((weight) => weight !== 1)) result.Weights = weights;

    if (Array.isArray(wp)) {
      // Array format (correct Hytale format)
      for (const entry of wp) {
        const childProp = (entry as Record<string, unknown>).ColumnProp;
        if (childProp && typeof childProp === "object" && "Type" in (childProp as Record<string, unknown>)) {
          props.push(transformNodeToInternal(childProp as Record<string, unknown>, { ...ctx, parentField: "Prop" }, metadata));
        } else {
          props.push(childProp);
        }
      }
    } else if (typeof wp === "object") {
      // Object format (legacy/fallback)
      for (const entry of Object.values(wp as Record<string, Record<string, unknown>>)) {
        const childProp = entry.ColumnProp;
        if (childProp && typeof childProp === "object" && "Type" in (childProp as Record<string, unknown>)) {
          props.push(transformNodeToInternal(childProp as Record<string, unknown>, { ...ctx, parentField: "Prop" }, metadata));
        } else {
          props.push(childProp);
        }
      }
    }

    result.Props = props;
    delete result.WeightedProps;
  }
  for (const key of CLUSTER_INPUTS) {
    const child = result[key];
    if (child && typeof child === "object" && "Type" in child) {
      result[key] = transformNodeToInternal(child as Record<string, unknown>, { ...ctx, parentField: key }, metadata);
    }
  }
  // Preserve Range, Seed, and DistanceCurve for round-trip fidelity.
  // These were previously deleted, causing data loss on re-export.
  return result;
}

// ---------------------------------------------------------------------------
// Curve point reverse transform
// ---------------------------------------------------------------------------

function reverseCurvePoints(points: unknown[]): unknown[] {
  return points.map((pt) => {
    if (pt && typeof pt === "object" && "In" in (pt as Record<string, unknown>)) {
      const obj = pt as Record<string, unknown>;
      return { x: obj.In ?? 0, y: obj.Out ?? 0 };
    }
    return pt;
  });
}

// ---------------------------------------------------------------------------
// Recursive $NodeId stripping for non-typed nested structures
// ---------------------------------------------------------------------------

function stripNodeIds(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripNodeIds(item));
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === "$NodeId") continue;
      result[k] = stripNodeIds(v);
    }
    return result;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Material object → string unwrapping
// ---------------------------------------------------------------------------

function unwrapMaterial(value: unknown): unknown {
  return plainMaterialName(value) ?? value;
}

// ---------------------------------------------------------------------------
// Inputs[] → named handle conversion
// ---------------------------------------------------------------------------

/**
 * `MultiMix` is overloaded. TerraNova's BlendCurve exports as a 3-input
 * MultiMix carrying a `Curve`, while Hytale's own form is an N-input node whose
 * `Keys` array of {Value, DensityIndex} indexes into `Inputs`.
 *
 * Only the former wants InputA/InputB/Factor. Applying those names to the
 * keyed form dropped every input past the third — including the selector — so
 * the node evaluated to NaN and took the whole graph with it.
 */
function hasKeyedMultiMixInputs(asset: Record<string, unknown>): boolean {
  // Deliberately not keyed on the type name: a Hytale MultiMix resolves to the
  // internal BlendCurve type, so checking for "MultiMix" here never matches.
  // The keyed shape is itself the discriminator — {Value, DensityIndex} entries
  // only appear on Hytale's N-input form.
  const keys = asset.Keys;
  if (!Array.isArray(keys) || keys.length === 0) return false;
  const first = keys[0];
  return typeof first === "object" && first !== null && "DensityIndex" in first;
}

function distributeInputs(
  inputs: unknown[],
  internalType: string,
  _ctx: ImportContext,
  asset?: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (asset && hasKeyedMultiMixInputs(asset)) {
    // The game takes the last input as the selector, whatever the keys say
    if (inputs.length > 1) result.Densities = inputs.slice(0, -1);
    if (inputs.length > 0) result.Selector = inputs[inputs.length - 1];
    return result;
  }
  const handleNames = HYTALE_ARRAY_TO_NAMED[internalType];
  if (!handleNames || inputs.length > handleNames.length) {
    // No named handles, or more inputs than the type has (the game ignores the
    // extra ones): keep them in their places, so an extra cannot replace a real one.
    result.Inputs = inputs;
    return result;
  }

  for (let i = 0; i < inputs.length; i++) result[handleNames[i]] = inputs[i];

  return result;
}

// ---------------------------------------------------------------------------
// Infer category from Hytale $NodeId prefix
// ---------------------------------------------------------------------------

let unnamedDensityCount = 0;

export function inferCategoryFromNodeId(nodeId: string): string | undefined {
  if (nodeId.includes("DensityNode") || nodeId.includes(".Density")) return "density";
  if (nodeId.includes("MaterialProvider")) return "material";
  if (nodeId.includes("SADMP") || nodeId.includes(".Layer")) return "layer";
  if (nodeId.includes(".Condition")) return "condition";
  if (nodeId.includes("Curve")) return "curve";
  if (nodeId.includes("CurvePoint")) return "curvePoint";
  if (nodeId.includes(".Pattern")) return "pattern";
  if (nodeId.includes(".Scanner")) return "scanner";
  if (nodeId.includes(".Assignments")) return "assignment";
  if (nodeId.includes(".PropDistribution")) return "propdistribution";
  if (nodeId.includes(".GraphPass")) return "graphpass";
  if (nodeId.includes("Positions")) return "position";
  if (nodeId.includes("VectorProvider") || nodeId.includes("Point3D")) return "vector";
  if (nodeId.includes("PointGenerator")) return "pointgenerator";
  if (nodeId.includes(".WorldStructure")) return "worldstructure";
  if (nodeId.includes(".CaveGenerator")) return "cavegenerator";
  if (nodeId.includes(".Generator")) return "generator";
  if (nodeId.includes("Biome")) return "biome";
  if (nodeId.includes("Terrain")) return "terrain";
  if (nodeId.includes("Prop")) return "prop";
  if (nodeId.includes(".Directionality")) return "directionality";
  if (nodeId.includes(".EnvironmentProvider")) return "environment";
  if (nodeId.includes(".TintProvider")) return "tint";
  if (nodeId.includes(".BlockMask")) return "blockMask";
  return undefined;
}

function inferCategoryFromType(type: string): string | undefined {
  if (!NON_DENSITY_BARE_SCHEMA_TYPES.has(type)) return undefined;
  const schemaCategory = getSchemaCategory(type);
  if (!schemaCategory || schemaCategory === AssetCategory.Density) return undefined;
  return SCHEMA_CATEGORY_TO_IMPORT_CATEGORY[schemaCategory];
}

// ---------------------------------------------------------------------------
// Standalone FieldFunction MaterialProvider with Delimiters → Materials[]
// ---------------------------------------------------------------------------

/**
 * Reverse a standalone FieldFunction MaterialProvider (with Delimiters array)
 * into the internal format with separate Materials[] and DelimiterRanges[].
 *
 * Hytale:                              Internal:
 * FieldFunction {                 →    FieldFunction {
 *   FieldFunction: <density>,           FieldFunction: <density>,
 *   Delimiters: [                       Materials: [matA, matB, ...],
 *     {From:0, To:25, Material:matA},   DelimiterRanges: [{From:0,To:25}, ...],
 *     {From:25, To:40, Material:matB},  ExportAs: ...
 *   ],                                }
 *   ExportAs: ...
 * }
 */
function reverseFieldFunctionMaterialDelimiters(
  asset: Record<string, unknown>,
  ctx: ImportContext,
  metadata: ImportMetadata,
): Record<string, unknown> {
  const output: Record<string, unknown> = { Type: asset.Type };

  // Transform the density subtree
  const densityTree = asset.FieldFunction as Record<string, unknown> | undefined;
  if (densityTree && typeof densityTree === "object" && "Type" in densityTree) {
    output.FieldFunction = transformNodeToInternal(densityTree, { ...ctx, parentField: "FieldFunction" }, metadata);
  }

  // Process Delimiters: extract Materials and ranges
  const delimiters = asset.Delimiters as Record<string, unknown>[];
  const materials: unknown[] = [];
  const delimiterRanges: Record<string, unknown>[] = [];

  for (const delimiter of delimiters) {
    // Extract and transform the Material
    const materialValue = delimiter.Material;
    if (materialValue && typeof materialValue === "object" && "Type" in (materialValue as Record<string, unknown>)) {
      materials.push(
        transformNodeToInternal(materialValue as Record<string, unknown>, { ...ctx, parentField: "Material" }, metadata),
      );
    } else {
      const unwrapped = unwrapMaterial(materialValue);
      if (typeof unwrapped === "string") {
        materials.push({ Type: "Constant", Material: unwrapped });
      } else if (unwrapped && typeof unwrapped === "object") {
        materials.push(stripNodeIds(unwrapped));
      } else {
        materials.push({ Type: "Constant", Material: "Air" });
      }
    }

    // Collect the range
    delimiterRanges.push({
      From: delimiter.From ?? 0,
      To: delimiter.To ?? 1000,
    });
  }

  output.Materials = materials;
  output.DelimiterRanges = delimiterRanges;

  // Preserve ExportAs if present
  if ("ExportAs" in asset) {
    output.ExportAs = asset.ExportAs;
  }

  return output;
}

// ---------------------------------------------------------------------------
// Queue[FieldFunction] → Conditional chain reverse transform
// ---------------------------------------------------------------------------

/** The upper limit a Conditional is exported with, in place of "no limit". */
const CONDITIONAL_UPPER_LIMIT = 1000;

/**
 * Whether a queue is one a Conditional chain can stand for: every entry but the
 * last has a single range with no real upper limit, and the last is a fallback.
 * Anything else (more ranges, an upper limit, other entries in between, or no
 * fallback) has no place in a Conditional and has to stay a Queue.
 */
function isConditionalChain(queue: Record<string, unknown>[]): boolean {
  if (queue.length < 2) return false;
  const fallback = queue[queue.length - 1];
  if (!fallback || fallback.Type === "FieldFunction" || fallback.Type === "Queue") return false;
  return queue.slice(0, -1).every((entry) => {
    if (entry?.Type !== "FieldFunction" || entry.ExportAs || entry.Skip === true || !Array.isArray(entry.Delimiters)) return false;
    const [range, ...others] = entry.Delimiters as Record<string, unknown>[];
    return others.length === 0 && typeof range?.From === "number" && range.To === CONDITIONAL_UPPER_LIMIT;
  });
}

/**
 * Reverse a Hytale Queue of FieldFunction entries (with Delimiters) back into
 * a nested Conditional chain for TerraNova's internal material model.
 *
 * Hytale:                              Internal:
 * Queue: [                              Conditional(T=0.7, cond=noise1,
 *   FieldFunction(ff=noise1,              true=MatA,
 *     delim=[{0.7,1000,MatA}]),           false=Conditional(T=0.45,
 *   FieldFunction(ff=noise2,                cond=noise2,
 *     delim=[{0.45,1000,MatB}]),            true=MatB,
 *   MatD  // fallback                       false=MatD))
 * ]
 */
function reverseQueueFieldFunctionChain(
  queueArray: Record<string, unknown>[],
  ctx: ImportContext,
  metadata: ImportMetadata,
): Record<string, unknown> {
  // Separate FieldFunction entries from fallback
  const ffEntries: Record<string, unknown>[] = [];
  let fallback: Record<string, unknown> | undefined;

  for (const item of queueArray) {
    if (item.Type === "FieldFunction" && "Delimiters" in item) {
      ffEntries.push(item);
    } else {
      // Last non-FieldFunction entry is the fallback
      fallback = item;
    }
  }

  // Build chain bottom-up: start with fallback as innermost FalseInput
  let result: Record<string, unknown>;

  if (fallback) {
    if ("Type" in fallback) {
      const imported = transformNodeToInternal(fallback, { ...ctx, parentField: "Material" }, metadata);
      result = typeof imported === "string" ? { Type: "Constant", Material: imported } : imported;
    } else {
      // Material leaf node
      const mat = unwrapMaterial(fallback);
      if (typeof mat === "string") {
        result = { Type: "Constant", Material: mat };
      } else {
        result = fallback;
      }
    }
  } else {
    result = { Type: "Constant", Material: "Air" };
  }

  // Iterate FieldFunction entries in reverse to build nested Conditionals
  for (let i = ffEntries.length - 1; i >= 0; i--) {
    const ff = ffEntries[i];
    const delimiters = ff.Delimiters as Record<string, unknown>[];

    if (!delimiters || delimiters.length === 0) continue;

    const delimiter = delimiters[0]; // Use first delimiter
    const threshold = delimiter.From as number;

    // Import density tree from FieldFunction field
    let condition: Record<string, unknown> | string;
    const densityTree = ff.FieldFunction as Record<string, unknown> | undefined;
    if (densityTree && typeof densityTree === "object" && "Type" in densityTree) {
      condition = transformNodeToInternal(densityTree, { ...ctx, parentField: "Condition" }, metadata);
    } else {
      condition = { Type: "Constant", Value: 0 };
    }

    // Import material from Delimiter
    let trueInput: Record<string, unknown> | string;
    const materialValue = delimiter.Material;
    if (materialValue && typeof materialValue === "object" && "Type" in (materialValue as Record<string, unknown>)) {
      trueInput = transformNodeToInternal(materialValue as Record<string, unknown>, { ...ctx, parentField: "Material" }, metadata);
    } else {
      const unwrapped = unwrapMaterial(materialValue);
      if (typeof unwrapped === "string") {
        trueInput = { Type: "Constant", Material: unwrapped };
      } else if (unwrapped && typeof unwrapped === "object") {
        trueInput = unwrapped as Record<string, unknown>;
      } else {
        trueInput = { Type: "Constant", Material: "Air" };
      }
    }

    result = {
      Type: "Conditional",
      Threshold: threshold,
      Condition: condition,
      TrueInput: trueInput,
      FalseInput: result,
    };
  }

  return result;
}

// ---------------------------------------------------------------------------
// Main recursive transformer
// ---------------------------------------------------------------------------

function transformNodeToInternal(
  asset: Record<string, unknown>,
  ctx: ImportContext,
  metadata: ImportMetadata,
): Record<string, unknown> | string {
  const result = convertNodeToInternal(asset, ctx, metadata);
  // A node its author turned off has to stay off, whatever shape it was read into.
  return asset.Skip === true && typeof result === "object" ? { ...result, Skip: true } : result;
}

/** Reads a plain X/Y/Z point, or null when the value is something else. */
function readPoint(value: unknown): { x: number; y: number; z: number } | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || "Type" in value) return null;
  const { X, Y, Z } = value as Record<string, unknown>;
  if (![X, Y, Z].some((component) => typeof component === "number")) return null;
  return { x: (X as number) ?? 0, y: (Y as number) ?? 0, z: (Z as number) ?? 0 };
}

function convertNodeToInternal(
  asset: Record<string, unknown>,
  ctx: ImportContext,
  metadata: ImportMetadata,
): Record<string, unknown> | string {
  // Material leaf: { $NodeId, Solid: "name" } without Type → unwrap to string
  if (!("Type" in asset) && "Solid" in asset) {
    return asset.Solid as string;
  }

  const hytaleType = asset.Type as string;
  const nodeId = asset.$NodeId as string | undefined;

  // Collect metadata
  if (nodeId) {
    if (asset.$Comment) {
      metadata.comments[nodeId] = asset.$Comment as string;
    }
  }

  // Determine category for field transforms
  const category = ctx.category ??
    (nodeId ? inferCategoryFromNodeId(nodeId) : undefined) ??
    HYTALE_TYPE_IMPORT_CATEGORY[hytaleType] ??
    inferCategoryFromType(hytaleType) ??
    (ctx.parentField ? inferCategoryFromParent(ctx.parentField) : "density");

  // A constant vector provider is one node holding its point
  const constantVector = hytaleType === "Constant" ? readPoint(asset.Vector) : null;
  if (constantVector) {
    return {
      Type: "Constant",
      ...(nodeId ? { __hytaleNodeId: nodeId } : {}),
      Value: constantVector,
      ...(asset.ExportAs ? { ExportAs: asset.ExportAs } : {}),
    };
  }

  // Detect Abs(SimplexNoise) compound → collapse to SimplexRidgeNoise
  if (hytaleType === "Abs" && "Inputs" in asset && Array.isArray(asset.Inputs)) {
    const rawInputs = asset.Inputs as Record<string, unknown>[];
    // An exported Abs is imported by name elsewhere, so it has to stay itself.
    if (rawInputs.length === 1 && rawInputs[0]?.Type && !asset.ExportAs && rawInputs[0].Skip !== true) {
      const innerType = rawInputs[0].Type as string;
      if (innerType === "SimplexNoise2D" || innerType === "SimplexNoise3D") {
        const ridgeType = innerType === "SimplexNoise2D" ? "SimplexRidgeNoise2D" : "SimplexRidgeNoise3D";
        // Process inner node, override its type to ridge
        const inner = transformNodeToInternal(rawInputs[0], ctx, metadata);
        if (typeof inner === "object") {
          (inner as Record<string, unknown>).Type = ridgeType;
          return inner;
        }
      }
    }
  }

  // Detect Normalizer(YValue) compound → collapse to GradientDensity
  if (hytaleType === "Normalizer" && "Inputs" in asset && Array.isArray(asset.Inputs)) {
    const rawInputs = asset.Inputs as Record<string, unknown>[];
    if (rawInputs.length === 1 && rawInputs[0]?.Type === "YValue" && rawInputs[0].Skip !== true) {
      const fromMin = (asset.FromMin as number) ?? 0;
      const fromMax = (asset.FromMax as number) ?? DEFAULT_WORLD_HEIGHT;
      return {
        Type: "GradientDensity",
        FromY: fromMax,
        ToY: fromMin,
      };
    }
  }

  // SpaceAndDepth keeps its layers, however many there are
  if (hytaleType === "SpaceAndDepth" && category === "material" &&
      "Layers" in asset && Array.isArray(asset.Layers)) {
    const fields: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(asset)) {
      if (key === "Type" || key === "$NodeId" || key === "$Comment" || key === "$NodeEditorMetadata" || key === "Skip") continue;
      fields[key] = value;
    }
    const reversed = reverseSpaceAndDepthFields(fields, ctx, metadata);
    return { Type: "SpaceAndDepth", ...reversed };
  }

  // Detect Cluster prop with WeightedProps → reverse to flat Props array
  if (hytaleType === "Cluster" && category === "prop" &&
      "WeightedProps" in asset) {
    const fields: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(asset)) {
      if (key === "Type" || key === "$NodeId" || key === "$Comment" || key === "$NodeEditorMetadata" || key === "Skip") continue;
      fields[key] = value;
    }
    const reversed = reverseClusterPropFields(fields, ctx, metadata);
    return { Type: "Cluster", ...reversed };
  }

  // Detect standalone FieldFunction MaterialProvider with Delimiters → expand to Materials[]
  // TerrainDensity has the same delimiters, without a density of its own
  if ((hytaleType === "TerrainDensity" || (hytaleType === "FieldFunction" && category === "material")) &&
      "Delimiters" in asset && Array.isArray(asset.Delimiters)) {
    return reverseFieldFunctionMaterialDelimiters(asset, ctx, metadata);
  }

  // Detect Queue[FieldFunction(Delimiters)] → reverse to Conditional chain
  if (hytaleType === "Queue" && category === "material" &&
      "Queue" in asset && Array.isArray(asset.Queue)) {
    const queueArray = asset.Queue as Record<string, unknown>[];
    if (isConditionalChain(queueArray)) {
      return reverseQueueFieldFunctionChain(queueArray, ctx, metadata);
    }
  }

  // Detect Mix with $Comment "Conditional(Threshold=X)" → recover density Conditional
  if (hytaleType === "Mix" && asset.$Comment && typeof asset.$Comment === "string") {
    const commentMatch = (asset.$Comment as string).match(/^Conditional\(Threshold=([-\d.]+)\)$/);
    if (commentMatch && "Inputs" in asset && Array.isArray(asset.Inputs)) {
      const threshold = parseFloat(commentMatch[1]);
      const rawInputs = asset.Inputs as Record<string, unknown>[];
      if (rawInputs.length >= 3) {
        // Inputs[0]=FalseInput, Inputs[1]=TrueInput, Inputs[2]=StepFactor(contains Condition)
        const falseInput = rawInputs[0] && typeof rawInputs[0] === "object" && "Type" in rawInputs[0]
          ? transformNodeToInternal(rawInputs[0], { ...ctx, parentField: "FalseInput" }, metadata)
          : rawInputs[0];
        const trueInput = rawInputs[1] && typeof rawInputs[1] === "object" && "Type" in rawInputs[1]
          ? transformNodeToInternal(rawInputs[1], { ...ctx, parentField: "TrueInput" }, metadata)
          : rawInputs[1];

        // Recover Condition from step function: Clamp → Multiplier → Sum → first input
        let condition: unknown = { Type: "Constant", Value: 0 };
        try {
          const clampInputs = rawInputs[2]?.Inputs as Record<string, unknown>[] | undefined;
          const multiplier = clampInputs?.[0];
          const mulInputs = (multiplier as Record<string, unknown>)?.Inputs as Record<string, unknown>[] | undefined;
          const sumNode = mulInputs?.[0];
          const sumInputs = (sumNode as Record<string, unknown>)?.Inputs as Record<string, unknown>[] | undefined;
          const conditionNode = sumInputs?.[0];
          if (conditionNode && typeof conditionNode === "object" && "Type" in conditionNode) {
            condition = transformNodeToInternal(conditionNode as Record<string, unknown>, { ...ctx, parentField: "Condition", category: "density" }, metadata);
          }
        } catch {
          // Fallback: leave condition as default Constant
        }

        return {
          Type: "Conditional",
          Threshold: threshold,
          Condition: condition,
          TrueInput: trueInput,
          FalseInput: falseInput,
        };
      }
    }
  }

  // Map type name
  let internalType = HYTALE_TO_INTERNAL_TYPES[hytaleType] ?? hytaleType;

  // Cube disambiguation: Hytale "Cube" with an Input field is math x^3 → CubeMath.
  // Hytale "Cube" without Input (has Curve) is the shape SDF → stays as "Cube".
  if (hytaleType === "Cube" && category === "density") {
    const hasInput = "Input" in asset || ("Inputs" in asset && Array.isArray(asset.Inputs) && asset.Inputs.length > 0);
    if (hasInput) {
      internalType = "CubeMath";
    }
  }

  // Build output -- preserve $NodeId so position metadata can be matched later
  const output: Record<string, unknown> = {
    Type: internalType,
    ...(nodeId ? { __hytaleNodeId: nodeId } : {}),
  };
  // Only a density has an `Inputs` list. A hand-written file has no $NodeId to say so,
  // and the list is renamed below, so the node gets an id that still says it
  // ("Cache" is also a vector, a position and a curve).
  if (!nodeId && category === "density" && Array.isArray(asset.Inputs)) {
    output.__hytaleNodeId = `${hytaleType}.Density-unnamed${++unnamedDensityCount}`;
  }

  // Switch → Conditional (density context only), for files where it stood in for one; a real Switch has cases
  if (hytaleType === "Switch" && category === "density" && !("SwitchCases" in asset)) {
    output.Type = "Conditional";
  }

  // Collect all non-meta fields (strip all $-prefixed Hytale editor metadata)
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(asset)) {
    if (key === "Type" || key === "Skip" || key.startsWith("$")) {
      continue;
    }
    fields[key] = value;
  }

  // Handle Inputs[] → named handles
  let processedFields = fields;
  if ("Inputs" in fields && Array.isArray(fields.Inputs)) {
    const inputs = (fields.Inputs as unknown[]).map((input) => {
      if (input && typeof input === "object" && "Type" in (input as Record<string, unknown>)) {
        return transformNodeToInternal(input as Record<string, unknown>, { ...ctx, parentField: "Input" }, metadata);
      }
      return input;
    });
    const { Inputs: _, ...rest } = processedFields;
    const resolvedType = output.Type as string;
    processedFields = { ...rest, ...distributeInputs(inputs, resolvedType, ctx, processedFields) };
  }

  // Apply per-type reverse field transformations
  // Noise types
  if (["SimplexNoise2D", "SimplexNoise3D", "SimplexRidgeNoise2D", "SimplexRidgeNoise3D",
       "CellNoise2D", "CellNoise3D"].includes(hytaleType)) {
    processedFields = reverseNoiseFields(processedFields, hytaleType);
  }

  // Floor / Ceiling: V2 "Limit" → internal "Floor"/"Ceiling"
  if (hytaleType === "Floor" && "Limit" in processedFields) {
    processedFields.Floor = processedFields.Limit;
    delete processedFields.Limit;
  }
  if (hytaleType === "Ceiling" && "Limit" in processedFields) {
    processedFields.Ceiling = processedFields.Limit;
    delete processedFields.Limit;
  }

  // Clamp / SmoothClamp
  if (hytaleType === "Clamp" || hytaleType === "SmoothClamp") {
    processedFields = reverseClampFields(processedFields);
  }

  // Smooth* field renames: Range→Smoothness, SmoothRange→Threshold
  if (["SmoothClamp", "SmoothMin", "SmoothMax", "SmoothFloor", "SmoothCeiling"].includes(hytaleType)) {
    processedFields = reverseSmoothFields(processedFields, hytaleType);
  }

  // Normalizer
  if (hytaleType === "Normalizer") {
    processedFields = reverseNormalizerFields(processedFields);
  }

  // Scale → ScaledPosition
  if (hytaleType === "Scale" && category === "density") {
    processedFields = reverseScaleFields(processedFields);
  }

  // Slider → TranslatedPosition
  if (hytaleType === "Slider" && category === "density") {
    processedFields = reverseSliderFields(processedFields);
  }

  // Rotator → RotatedPosition
  if (hytaleType === "Rotator" && category === "density") {
    processedFields = reverseRotatorFields(processedFields);
  }

  // Plane: PlaneNormal → Normal, IsAnchored stays
  if (hytaleType === "Plane") {
    if ("PlaneNormal" in processedFields) {
      processedFields.Normal = processedFields.PlaneNormal;
      delete processedFields.PlaneNormal;
    }
  }

  // FastGradientWarp: convert Hytale field names to internal names
  if (hytaleType === "FastGradientWarp") {
    processedFields = reverseFastGradientWarpFields(processedFields);
  }

  // AmplitudeConstant → LinearTransform
  if (hytaleType === "AmplitudeConstant") {
    processedFields = reverseAmplitudeConstantFields(processedFields);
  }

  // Pow maps to Pow (identity); Exponent passes through untouched.

  // YOverride / XOverride / ZOverride: Value → OverrideY / OverrideX / OverrideZ
  if (hytaleType === "YOverride" && "Value" in processedFields) {
    processedFields.OverrideY = processedFields.Value;
    delete processedFields.Value;
  }
  if (hytaleType === "XOverride" && "Value" in processedFields) {
    processedFields.OverrideX = processedFields.Value;
    delete processedFields.Value;
  }
  if (hytaleType === "ZOverride" && "Value" in processedFields) {
    processedFields.OverrideZ = processedFields.Value;
    delete processedFields.Value;
  }

  // ColumnLinear scanner
  if (hytaleType === "ColumnLinear" && category === "scanner") {
    processedFields = reverseColumnLinearFields(processedFields);
  }

  // Prefab prop
  if (hytaleType === "Prefab" && category === "prop") {
    processedFields = reversePrefabPropFields(processedFields);
  }

  if (hytaleType === "DensitySelector") {
    processedFields = reverseDensitySelectorFields(processedFields);
  }

  // Column prop
  if (hytaleType === "Column" && category === "prop") {
    processedFields = reverseColumnPropFields(processedFields);
  }

  // Box prop
  if (hytaleType === "Box" && category === "prop") {
    processedFields = reverseBoxPropFields(processedFields);
  }

  // Position Offset
  if (internalType === "Offset" && category === "position") {
    processedFields = reversePositionOffsetFields(processedFields);
  }

  // Mesh2D position → reverse PointGenerator nesting
  if (hytaleType === "Mesh2D" && category === "position") {
    processedFields = reverseMesh2DPositionFields(processedFields);
  }

  // Environment: Constant → Default only for the literal "default" sentinel.
  // Real Hytale biomes mostly use Constant with named env assets (Env_*), and
  // those must stay Constant to round-trip without losing references.
  if (hytaleType === "Constant" && category === "environment") {
    const envName = processedFields.Environment;
    if (typeof envName !== "string" || envName.toLowerCase() === "default") {
      output.Type = "Default";
      delete processedFields.Environment;
    } else {
      output.Type = "Constant";
    }
  }

  // PositionsCellNoise: flatten ReturnType/DistanceFunction enum objects to strings
  if (internalType === "PositionsCellNoise") {
    if (processedFields.ReturnType && typeof processedFields.ReturnType === "object") {
      const rt = processedFields.ReturnType as Record<string, unknown>;
      processedFields.ReturnType = (rt.Type as string) ?? "Distance";
      if (rt.Type === "Curve" && rt.Curve) {
        processedFields.ReturnCurve = rt.Curve;
      } else if (rt.Type === "CellValue") {
        // The density each cell samples at its own position, and the value where no cell is in reach.
        if (rt.Density) processedFields.ReturnDensity = rt.Density;
        if (typeof rt.DefaultValue === "number") processedFields.ReturnDefaultValue = rt.DefaultValue;
      } else if (Object.keys(rt).some((key) => key !== "Type" && !key.startsWith("$"))) {
        // Settings this editor has no fields for (the Density return type's
        // delimiters, for one) ride along as text so a save writes them back.
        processedFields.ReturnTypeData = JSON.stringify(rt);
      }
    }
    // Normalize: when ReturnType is the string "Curve" with a top-level Curve field,
    // rename Curve → ReturnCurve so both Hytale format variants use the same field name.
    if (processedFields.ReturnType === "Curve" && processedFields.Curve) {
      processedFields.ReturnCurve = processedFields.Curve;
      delete processedFields.Curve;
    }
    if (processedFields.DistanceFunction && typeof processedFields.DistanceFunction === "object") {
      const df = processedFields.DistanceFunction as Record<string, unknown>;
      processedFields.DistanceFunction = (df.Type as string) ?? "Euclidean";
    }
  }

  // Process remaining fields recursively
  for (const [key, value] of Object.entries(processedFields)) {
    // Curve points
    if (key === "Points" && Array.isArray(value)) {
      output[key] = reverseCurvePoints(value);
      continue;
    }

    // Material unwrapping (non-typed objects with Solid)
    if (key === "Material") {
      const unwrapped = unwrapMaterial(value);
      if (typeof unwrapped === "string") {
        output[key] = unwrapped;
        continue;
      }
    }

    // Detect Point3D objects: no Type field, has X/Y/Z numeric fields.
    // Convert to a typed Constant vector so jsonToGraph creates a proper child node.
    const point = readPoint(value);
    if (point) {
      output[key] = { Type: "Constant", Value: point };
      continue;
    }

    // Nested asset object
    if (
      value && typeof value === "object" && !Array.isArray(value) &&
      "Type" in (value as Record<string, unknown>)
    ) {
      output[key] = transformNodeToInternal(value as Record<string, unknown>, { ...ctx, parentField: key }, metadata);
      continue;
    }

    // Array of nested assets
    if (
      Array.isArray(value) && value.length > 0 &&
      typeof value[0] === "object" && value[0] !== null &&
      "Type" in value[0]
    ) {
      output[key] = value.map((item) =>
        transformNodeToInternal(item as Record<string, unknown>, { ...ctx, parentField: key }, metadata),
      );
      continue;
    }

    // Array of material-like objects (no Type, has Solid)
    if (
      Array.isArray(value) && value.length > 0 &&
      typeof value[0] === "object" && value[0] !== null &&
      "Solid" in value[0] && !("Type" in value[0])
    ) {
      output[key] = value.map((item) => unwrapMaterial(stripNodeIds(item)));
      continue;
    }

    // Named-map of nested assets (V2 StringCodecMapCodec: { "key1": {Type:...}, "key2": {Type:...} })
    // Convert to array and recursively transform each entry.
    if (
      value && typeof value === "object" && !Array.isArray(value) &&
      !("Type" in (value as Record<string, unknown>))
    ) {
      const entries = Object.values(value as Record<string, unknown>);
      if (
        entries.length > 0 &&
        entries.every((e) => e && typeof e === "object" && "Type" in (e as Record<string, unknown>))
      ) {
        output[key] = entries.map((item) =>
          transformNodeToInternal(item as Record<string, unknown>, { ...ctx, parentField: key }, metadata),
        );
        continue;
      }
    }

    // Pass through — strip $NodeId from non-typed nested structures
    if (Array.isArray(value)) {
      output[key] = stripNodeIds(value);
    } else if (value && typeof value === "object" && !("Type" in (value as Record<string, unknown>))) {
      output[key] = stripNodeIds(value);
    } else {
      output[key] = value;
    }
  }

  // Per-node Hytale $Comment → TerraNova inspector note (not canvas comment nodes)
  if (asset.$Comment && typeof asset.$Comment === "string") {
    const comment = asset.$Comment as string;
    const isConditionalTag =
      hytaleType === "Mix" && /^Conditional\(Threshold=/.test(comment);
    if (!isConditionalTag) {
      output._comment = comment;
    }
  }

  return output;
}

function inferCategoryFromParent(parentField: string): string {
  const map: Record<string, string> = {
    Density: "density",
    DensityFunction: "density",
    Input: "density",
    InputA: "density",
    InputB: "density",
    Condition: "density",
    Conditions: "condition",
    TrueInput: "density",
    FalseInput: "density",
    Factor: "density",
    Offset: "density",
    WarpSource: "density",
    WarpVector: "density",
    Amplitude: "density",
    YProvider: "density",
    Inputs: "density",
    MaterialProvider: "material",
    Solid: "material",
    Empty: "material",
    Depth: "material",
    Space: "material",
    Low: "material",
    High: "material",
    Material: "material",
    Materials: "material",
    Curve: "curve",
    Pattern: "pattern",
    SubPattern: "pattern",
    Floor: "pattern",
    Ceiling: "pattern",
    Surface: "pattern",
    Medium: "pattern",
    Wall: "pattern",
    Origin: "pattern",
    Patterns: "pattern",
    MoldingPattern: "pattern",
    NorthPattern: "pattern",
    SouthPattern: "pattern",
    EastPattern: "pattern",
    WestPattern: "pattern",
    MoldingScanner: "scanner",
    Curves: "curve",
    CurveA: "curve",
    CurveB: "curve",
    Mask: "blockMask",
    Props: "prop",
    BlockMask: "blockMask",
    PositionProvider: "position",
    Positions: "position",
    Distributor: "position",
    Cluster: "position",
    PropDistribution: "propdistribution",
    PropDistributions: "propdistribution",
    Scanner: "scanner",
    ChildScanner: "scanner",
    Prop: "prop",
    Assignments: "assignment",
    Top: "assignment",
    Bottom: "assignment",
    Layers: "layer",
    Layer: "layer",
    PointGenerator: "pointgenerator",
    Biome: "biome",
    WorldStructure: "worldstructure",
    Generator: "generator",
    CaveGenerator: "cavegenerator",
    Queue: "material",
    Directionality: "directionality",
    EnvironmentProvider: "environment",
    TintProvider: "tint",
    VectorProvider: "vector",
    NewYAxis: "vector",
  };
  return map[parentField] ?? "density";
}

// ---------------------------------------------------------------------------
// Top-level import function
// ---------------------------------------------------------------------------

/**
 * Transform a Hytale-native JSON asset tree into TerraNova internal format.
 * Returns the transformed asset and collected metadata.
 */
export function hytaleToInternal(
  json: Record<string, unknown>,
): { asset: Record<string, unknown>; metadata: ImportMetadata } {
  const metadata: ImportMetadata = {
    comments: {},
    nodeIds: {},
    nodePositions: {},
    hytaleComments: [],
    hytaleGroups: [],
  };

  // Collect $NodeEditorMetadata from root
  if ("$NodeEditorMetadata" in json) {
    const raw = json.$NodeEditorMetadata as Record<string, unknown>;
    metadata.nodeEditorMetadata = raw;
    const parsed = parseNodeEditorMetadata(raw);
    metadata.nodePositions = parsed.nodePositions;
    metadata.hytaleComments = parsed.hytaleComments;
    metadata.hytaleGroups = parsed.hytaleGroups;
  } else {
    mergeRootEditorAnnotations(json, metadata);
  }

  const result = transformNodeToInternal(json, {}, metadata);

  // The result should be an object (not string) for a root node
  if (typeof result === "string") {
    return { asset: { Type: "Constant", Material: result }, metadata };
  }

  return { asset: result, metadata };
}

// ---------------------------------------------------------------------------
// Fluid extraction from Solidity Empty branch
// ---------------------------------------------------------------------------

/**
 * Inspect the Empty branch of a Solidity MaterialProvider for fluid info.
 * Handles two shapes:
 *  1. Direct SimpleHorizontal (Eldritch Spirelands deployed format)
 *  2. Queue wrapping a SimpleHorizontal (TheUnderworld format — fluid is last Queue entry)
 *
 * Returns { level, material } if a non-boilerplate fluid is found, else null.
 */
export function extractFluidInfo(
  emptyBranch: Record<string, unknown>,
): { level: number; material: string } | null {
  // Direct SimpleHorizontal
  if (emptyBranch.Type === "SimpleHorizontal" && "TopY" in emptyBranch) {
    const mat = emptyBranch.Material as Record<string, unknown> | undefined;
    if (mat && mat.Type === "Constant") {
      const inner = mat.Material as Record<string, unknown> | undefined;
      if (inner && typeof inner === "object" && "Fluid" in inner) {
        return { level: emptyBranch.TopY as number, material: inner.Fluid as string };
      }
    }
    return null;
  }

  // Queue wrapping SimpleHorizontal(s) — check each entry
  if (emptyBranch.Type === "Queue" && Array.isArray(emptyBranch.Queue)) {
    for (const entry of emptyBranch.Queue as Record<string, unknown>[]) {
      if (entry.Type === "SimpleHorizontal" && "TopY" in entry) {
        const mat = entry.Material as Record<string, unknown> | undefined;
        if (mat && mat.Type === "Constant") {
          const inner = mat.Material as Record<string, unknown> | undefined;
          if (inner && typeof inner === "object" && "Fluid" in inner) {
            return { level: entry.TopY as number, material: inner.Fluid as string };
          }
        }
      }
    }
  }

  return null;
}

/**
 * Transform a Hytale-native biome wrapper into TerraNova internal format.
 */
export function hytaleToInternalBiome(
  json: Record<string, unknown>,
): { wrapper: Record<string, unknown>; metadata: ImportMetadata } {
  const metadata: ImportMetadata = {
    comments: {},
    nodeIds: {},
    nodePositions: {},
    hytaleComments: [],
    hytaleGroups: [],
  };

  if ("$NodeEditorMetadata" in json) {
    const raw = json.$NodeEditorMetadata as Record<string, unknown>;
    metadata.nodeEditorMetadata = raw;
    const parsed = parseNodeEditorMetadata(raw);
    metadata.nodePositions = parsed.nodePositions;
    metadata.hytaleComments = parsed.hytaleComments;
    metadata.hytaleGroups = parsed.hytaleGroups;
  }

  const output: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(json)) {
    // Strip all $-prefixed Hytale editor metadata ($NodeId, $Comment, $Position, $Title, $WorkspaceID, $Groups, etc.)
    if (key.startsWith("$")) {
      continue;
    }

    if (key === "Terrain" && value && typeof value === "object") {
      const terrain = { ...(value as Record<string, unknown>) };
      delete terrain.$NodeId;
      if (terrain.Density && typeof terrain.Density === "object" && "Type" in (terrain.Density as Record<string, unknown>)) {
        const result = transformNodeToInternal(terrain.Density as Record<string, unknown>, { parentField: "Density" }, metadata);
        terrain.Density = result;
      }
      // Strip Runtime $NodeId
      if (terrain.Runtime && typeof terrain.Runtime === "object") {
        const rt = terrain.Runtime as Record<string, unknown>;
        delete rt.$NodeId;
      }
      output[key] = terrain;
      continue;
    }

    if (key === "MaterialProvider" && value && typeof value === "object" && "Type" in (value as Record<string, unknown>)) {
      const mp = value as Record<string, unknown>;
      if (mp.Type === "Solidity" && mp.Solid && typeof mp.Solid === "object") {
        // Unwrap Solidity envelope — transform the Solid child as the actual provider.
        output[key] = transformNodeToInternal(mp.Solid as Record<string, unknown>, { parentField: "MaterialProvider" }, metadata);
        // Extract fluid info from Empty branch if present (non-boilerplate)
        if (mp.Empty && typeof mp.Empty === "object") {
          const fluidInfo = extractFluidInfo(mp.Empty as Record<string, unknown>);
          if (fluidInfo) {
            output.FluidLevel = fluidInfo.level;
            output.FluidMaterial = fluidInfo.material;
          }
          // Always kept: the level and material alone leave out the base heights,
          // the bottom, and any further bands or fluids.
          output._originalEmptyBranch = mp.Empty;
        }
        // The envelope's own settings, such as the ExportAs other files import it by
        const { Type: _type, Solid: _solid, Empty: _empty, ...rest } = mp;
        const envelope = Object.entries(rest).filter(([name, held]) => !name.startsWith("$") && !(name === "Skip" && held === false));
        if (envelope.length > 0) output._solidityEnvelope = Object.fromEntries(envelope);
      } else {
        output[key] = transformNodeToInternal(mp, { parentField: "MaterialProvider" }, metadata);
        // Saved as it came: wrapping it in a Solidity would set what fills open space
        output._bareMaterialProvider = true;
      }
      continue;
    }

    if (key === "Props" && Array.isArray(value)) {
      output[key] = value.map((prop) => {
        if (!prop || typeof prop !== "object") return prop;
        const propObj: Record<string, unknown> = {};
        for (const [pk, pv] of Object.entries(prop as Record<string, unknown>)) {
          if (pk === "$NodeId") continue;
          if ((pk === "Positions" || pk === "Assignments" || pk === "Prop" || pk === "PropDistribution") &&
              pv && typeof pv === "object" && "Type" in (pv as Record<string, unknown>)) {
            propObj[pk] = transformNodeToInternal(pv as Record<string, unknown>, { parentField: pk }, metadata);
          } else {
            propObj[pk] = pv;
          }
        }
        return propObj;
      });
      continue;
    }

    if ((key === "EnvironmentProvider" || key === "TintProvider") &&
        value && typeof value === "object" && "Type" in (value as Record<string, unknown>)) {
      output[key] = transformNodeToInternal(value as Record<string, unknown>, { parentField: key }, metadata);
      continue;
    }

    // Pass through non-typed fields
    output[key] = value;
  }

  return { wrapper: output, metadata };
}
