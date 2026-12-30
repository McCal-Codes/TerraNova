import { toBundleTypeKey } from "@/schema/categoryPrefixes";

/**
 * Single source of truth for all legacy type keys — node types that existed
 * in earlier versions of Hytale's worldgen API but are no longer present in
 * the current release generator. Legacy nodes still load and render correctly
 * but are hidden from the Quick Add palette and display an amber LEGACY badge.
 */

// ---------------------------------------------------------------------------
// Pre-release node types — only available in Hytale pre-release builds.
// Hidden from the palette on the release channel; shown with a PRE badge
// when the user selects the pre-release asset channel in Settings.
// ---------------------------------------------------------------------------

export const PRERELEASE_TYPE_KEYS: ReadonlySet<string> = new Set([
  "PropDistribution:VerticalBound",
]);

export function isPrereleaseTypeKey(typeKey: string): boolean {
  return PRERELEASE_TYPE_KEYS.has(typeKey);
}

// Category-qualified registrations present in Update 6 and removed by 0.8.1.
// Keep the corresponding editor definitions for loading and migrating projects.
const RETIRED_WORLDGEN_TYPES = new Set([
  "Density:Amplitude", "Density:AmplitudeConstant", "Density:Cache2D",
  "Density:Ceiling", "Density:Floor", "Density:Gradient", "Density:Offset",
  "Density:OffsetConstant", "Density:Pipeline", "Density:SmoothCeiling",
  "Density:SmoothFloor",
  "Directionality:Imported", "Directionality:Pattern", "Directionality:Random",
  "Directionality:Static", "PointGenerator:Mesh", "PositionProvider:Mesh2D",
  "PositionProvider:Mesh3D", "Prop:Box", "Prop:Cluster", "Prop:Column",
  "Scanner:Area", "Scanner:ColumnLinear", "Scanner:ColumnRandom",
]);

const RETIRED_PRERELEASE_TYPES = new Set([
  "MaterialProvider:DownwardDepth", "MaterialProvider:DownwardSpace",
  "MaterialProvider:TerrainDensity", "MaterialProvider:UpwardDepth",
  "MaterialProvider:UpwardSpace",
]);

export function isWorldgenTypeRetired(typeKey: string, channel?: string | null): boolean {
  const registryKey = typeKey.includes(":") ? toBundleTypeKey(typeKey) : `Density:${typeKey}`;
  return RETIRED_WORLDGEN_TYPES.has(registryKey)
    || (channel === "pre-release" && RETIRED_PRERELEASE_TYPES.has(registryKey));
}

export function canCreateWorldgenNode(typeKey: string, channel: string): boolean {
  return isPaletteTypeKeyVisible(typeKey)
    && !isWorldgenTypeRetired(typeKey, channel)
    && (channel === "pre-release" || !isPrereleaseTypeKey(typeKey));
}
export const LEGACY_TYPE_KEYS: ReadonlySet<string> = new Set([
  // Density (43 legacy — all removed from the registry)
  "SimplexRidgeNoise2D", "SimplexRidgeNoise3D",
  "FractalNoise2D", "FractalNoise3D",
  "VoronoiNoise2D", "VoronoiNoise3D",
  "SumSelf", "WeightedSum", "Square", "CubeRoot", "CubeMath",
  "Inverse", "Modulo", "ClampToIndex", "DoubleNormalizer",
  "RangeChoice", "Interpolate", "DistanceFromOrigin", "DistanceFromAxis",
  "DistanceFromPoint", "AngleFromOrigin", "AngleFromPoint",
  "HeightAboveSurface", "MirroredPosition", "QuantizedPosition",
  "Conditional", "AverageFunction",
  "SurfaceDensity", "TerrainBoolean", "TerrainMask",
  "GradientDensity", "BeardDensity", "ColumnDensity", "CaveDensity",
  "SplineFunction", "FlatCache", "Wrap",
  "Zero", "One", "Debug", "Passthrough", "YGradient",
  // "Amplitude" was here, and should not have been: Update 6 registers
  // AmplitudeDensityAsset and a shipped biome uses it. It takes a FunctionForY
  // curve, so the old rewrite to AmplitudeConstant (Scale/Offset) was not an
  // equivalent either. `update6Legacy.test.ts` now catches this class of error.
  // Density — old names replaced by V2 names
  "Product", "Negate", "SquareRoot", "ImportedValue", "LinearTransform",
  "CoordinateX", "CoordinateY", "CoordinateZ", "CurveFunction",
  "Blend", "BlendCurve", "MinFunction", "MaxFunction",
  "CacheOnce", "TranslatedPosition", "ScaledPosition", "RotatedPosition",
  "DomainWarp2D", "DomainWarp3D",
  // Curves (9)
  "Curve:Noise", "Curve:StepFunction", "Curve:Threshold",
  "Curve:SmoothStep", "Curve:Power", "Curve:LinearRemap",
  "Curve:Cache", "Curve:Exported", "Curve:Blend",
  // Materials (10)
  "Material:Solid", "Material:Empty", "Material:Exported",
  "Material:Conditional", "Material:Blend", "Material:HeightGradient",
  "Material:NoiseSelector", "Material:Surface", "Material:Cave", "Material:Cluster",
  // Patterns (5)
  "Pattern:Exported", "Pattern:Conditional", "Pattern:Blend",
  "Pattern:Union", "Pattern:Intersection",
  // Positions (4)
  "Position:SurfaceProjection", "Position:Exported",
  "Position:Conditional", "Position:DensityBased",
  // Props (4)
  "Prop:Surface", "Prop:Cave", "Prop:Conditional", "Prop:Exported",
  // Environment (1)
  "Environment:Exported",
  // Tint (1)
  "Tint:Exported",
  // Directionality (3)
  "Directionality:Uniform", "Directionality:Directional", "Directionality:Normal",

  // ── Checked against Update 6's registry and the shipped assets ──────────
  // None of these is registered for its category, and none appears in any of
  // the 26,871 shipped asset files under the field its category occupies.
  // (Category-scoped: a bare name search is worthless here — "Single" matches
  // 2,734 item-drop containers that have nothing to do with worldgen.)
  //
  // Environment and Tint register only Constant and DensityDelimited (plus Mix
  // for Tint). The prefixed spellings never existed in the format, and Imported
  // — registered for nineteen other categories — is not one of theirs.
  "Environment:EnvironmentConstant", "Environment:EnvironmentDensityDelimited",
  "Environment:Biome", "Environment:Default", "Environment:Imported",
  "Tint:TintConstant", "Tint:TintDensityDelimited",
  "Tint:Gradient", "Tint:Imported",
  // Mesh is registered, but as a PointGenerator, not a PositionProvider.
  "Position:Mesh", "Position:Positions", "Position:Empty",
  "Prop:Curve", "Prop:UniquePrefab", "Prop:WeightedRandom",
  "Material:WeightedRandom",
  "Pattern:Gap",
  "Scanner:Direct",
]);

/**
 * Bundle nodes whose descriptions mention deprecated/legacy but remain loadable
 * in release assets (not removed from the API).
 */
export const DEPRECATED_TYPE_KEYS: ReadonlySet<string> = new Set([
  "Cache2D",
]);

/**
 * Type keys that are still registered for loading old projects, but should not
 * be offered for newly-created graphs because the current Hytale API exposes a
 * clearer canonical V2 name.
 */
export const NON_CANONICAL_PALETTE_TYPE_KEYS: ReadonlySet<string> = new Set([
  // Density aliases kept for backwards compatibility with old TerraNova files.
  "Product",
  "Negate",
  "CurveFunction",
  "CacheOnce",
  "ImportedValue",
  "Blend",
  "MinFunction",
  "MaxFunction",
  "CoordinateX",
  "CoordinateY",
  "CoordinateZ",
  "SquareRoot",
  "DomainWarp2D",
  "DomainWarp3D",
  "LinearTransform",
  "BlendCurve",
  "TranslatedPosition",
  "ScaledPosition",
  "RotatedPosition",

  // Current Javadocs expose Cache2dDensityAsset_Deprecated. Keep loading it,
  // but prefer CacheDensityAsset for newly-created graphs.
  "Cache2D",

  // Layer sub-assets now have their own category; keep old material-prefixed
  // layer nodes loadable but prefer Layer:* for newly-created graphs.
  "Material:ConstantThickness",
  "Material:NoiseThickness",
  "Material:RangeThickness",
  "Material:WeightedThickness",
]);

/** Active V2 nodes whose Hytale source descriptions still say "Legacy". */
export const ACTIVE_V2_MISLABELED_DESCRIPTIONS: ReadonlySet<string> = new Set([
  "AmplitudeConstant",
  "OffsetConstant",
]);

export type DeprecationTier = "active" | "deprecated" | "legacy";

/**
 * Check whether a full node type key (e.g. "SimplexRidgeNoise2D" or "Curve:Noise")
 * is a legacy type removed from the current Hytale generator API.
 */
export function isLegacyTypeKey(typeKey: string): boolean {
  return LEGACY_TYPE_KEYS.has(typeKey);
}

export function isDeprecatedTypeKey(typeKey: string): boolean {
  return DEPRECATED_TYPE_KEYS.has(typeKey) || NON_CANONICAL_PALETTE_TYPE_KEYS.has(typeKey);
}

export function getDeprecationTier(typeKey: string): DeprecationTier {
  if (isLegacyTypeKey(typeKey)) return "legacy";
  if (isDeprecatedTypeKey(typeKey)) return "deprecated";
  return "active";
}

/**
 * Whether a type should be offered in new-node UI surfaces.
 * Existing projects can still load registered legacy/non-canonical nodes.
 */
export function isPaletteTypeKeyVisible(typeKey: string): boolean {
  return getDeprecationTier(typeKey) === "active";
}

/**
 * Maps a legacy type key to its closest modern replacement, where a safe 1:1
 * substitution exists. Returns null when no direct replacement is available
 * (the user must manually recreate the node with the correct modern type).
 *
 * Replacement keys use the same full-key format as the legacy keys.
 */
export const LEGACY_TYPE_REPLACEMENTS: ReadonlyMap<string, string> = new Map([
  // Density — direct functional equivalents
  ["SimplexRidgeNoise2D", "SimplexNoise2D"],
  ["SimplexRidgeNoise3D", "SimplexNoise3D"],
  ["FractalNoise2D",      "SimplexNoise2D"],
  ["FractalNoise3D",      "SimplexNoise3D"],
  ["DoubleNormalizer",    "Normalizer"],
  ["AverageFunction",     "Mix"],
  ["Interpolate",         "Mix"],
  ["GradientDensity",     "Gradient"],
  ["YGradient",           "Gradient"],
  ["DistanceFromOrigin",  "Distance"],
  ["DistanceFromPoint",   "Distance"],
  ["DistanceFromAxis",    "Distance"],
  ["AngleFromOrigin",     "Angle"],
  ["AngleFromPoint",      "Angle"],
  ["FlatCache",           "Cache"],
  ["Zero",                "Constant"],
  ["One",                 "Constant"],
  ["VoronoiNoise2D",     "CellNoise2D"],
  ["VoronoiNoise3D",     "CellNoise3D"],
  ["Cache2D",             "Cache"],
  // Old names → V2 names
  ["Product",             "Multiplier"],
  ["Negate",              "Inverter"],
  ["SquareRoot",          "Sqrt"],
  ["ImportedValue",       "Imported"],
  ["LinearTransform",     "AmplitudeConstant"],
  ["CoordinateX",         "XValue"],
  ["CoordinateY",         "YValue"],
  ["CoordinateZ",         "ZValue"],
  ["CurveFunction",       "CurveMapper"],
  ["Blend",               "Mix"],
  ["BlendCurve",          "MultiMix"],
  ["MinFunction",         "Min"],
  ["MaxFunction",         "Max"],
  ["CacheOnce",           "Cache"],
  ["TranslatedPosition",  "Slider"],
  ["ScaledPosition",      "Scale"],
  ["RotatedPosition",     "Rotator"],
  ["DomainWarp2D",        "FastGradientWarp"],
  ["DomainWarp3D",        "FastGradientWarp"],
  // Layer thickness — material-prefixed → Layer:*
  ["Material:ConstantThickness", "Layer:ConstantThickness"],
  ["Material:NoiseThickness",    "Layer:NoiseThickness"],
  ["Material:RangeThickness",    "Layer:RangeThickness"],
  ["Material:WeightedThickness", "Layer:WeightedThickness"],
  // Curves — direct functional equivalents
  ["Curve:Blend",         "Curve:Sum"],
  ["Curve:Cache",         "Curve:Manual"],
  ["Curve:Noise",         "Curve:Manual"],
  ["Curve:StepFunction",  "Curve:Manual"],
  ["Curve:Threshold",     "Curve:Manual"],
  ["Curve:SmoothStep",    "Curve:Manual"],
  ["Curve:Power",         "Curve:Manual"],
  ["Curve:LinearRemap",   "Curve:Manual"],
  // Editor keys that lost category prefix on import (e.g. $DisconnectedTrees roots)
  ["Manual",              "Curve:Manual"],
  ["Curve:Mix",           "Mix"],
  // Update 6 spellings for the prefixed Environment/Tint names.
  ["Environment:EnvironmentConstant",         "Environment:Constant"],
  ["Environment:EnvironmentDensityDelimited", "Environment:DensityDelimited"],
  ["Tint:TintConstant",                       "Tint:Constant"],
  ["Tint:TintDensityDelimited",               "Tint:DensityDelimited"],
  // Same node, filed under the category that actually registers it.
  ["Position:Mesh",                           "PointGenerator:Mesh"],
  // Weighted selection kept the behaviour and dropped "Random" from the name.
  ["Prop:WeightedRandom",                     "Prop:Weighted"],
  ["Material:WeightedRandom",                 "Material:Weighted"],
]);

/**
 * Returns the modern replacement type key for a legacy type key, or null if
 * no direct replacement is available.
 */
export function getLegacyReplacement(typeKey: string): string | null {
  return LEGACY_TYPE_REPLACEMENTS.get(typeKey) ?? null;
}

/** True when the node should show a deprecation badge and validation warning. */
export function isDeprecatedOrLegacyTypeKey(typeKey: string): boolean {
  const tier = getDeprecationTier(typeKey);
  return tier === "legacy" || tier === "deprecated";
}
