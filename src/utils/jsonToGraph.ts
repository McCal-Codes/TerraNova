import type { Node, Edge } from "@xyflow/react";
import bundleJson from "@/data/terranova-bundle.json";
import { inferCategoryFromNodeId } from "./hytaleToInternal";
import { HYTALE_ARRAY_TO_NAMED } from "./translationMaps";
import { findHandleDef, getHandles, HANDLE_REGISTRY } from "@/nodes/handleRegistry";
import { getSchemaCategory } from "@/schema/schemaLoader";
import {
  BUNDLE_CATEGORY_TO_ASSET,
  CATEGORY_TO_EDITOR_PREFIX,
  FIELD_CATEGORY_PREFIX,
} from "@/schema/categoryPrefixes";
import { AssetCategory } from "@/schema/types";

const bundleNodes = (bundleJson as { nodes: Record<string, { category: string }> }).nodes;

/** Nesting fields that imply a Curve child even when the Type string is density-category (Mix). */
const CURVE_NESTING_FIELDS = new Set([
  "Curve",
  "Curves",
  "ReturnCurve",
  "AngleCurve",
  "DistanceCurve",
  "PinchCurve",
  "TwistCurve",
  "RatioCurve",
  "RadialCurve",
  "AxialCurve",
]);

/** Editor prefix for a bare Hytale Type string (Manual → Curve, Mix → none). */
function editorPrefixFromBareBundleType(assetType: string): string | null {
  const bundleNode = bundleNodes[assetType];
  if (!bundleNode) return null;
  const assetCategory = BUNDLE_CATEGORY_TO_ASSET[bundleNode.category];
  if (!assetCategory || assetCategory === AssetCategory.Density) return null;
  return CATEGORY_TO_EDITOR_PREFIX[assetCategory] ?? null;
}

interface V2Asset {
  Type?: string;
  [key: string]: unknown;
}

interface GraphResult {
  nodes: Node[];
  edges: Edge[];
}

function forTypes(prefix: string, types: string[], renames: Record<string, string>): Record<string, Record<string, string>> {
  return Object.fromEntries(types.map((type) => [`${prefix}:${type}`, renames]));
}

/**
 * Migration map for renamed handles.
 * Maps nodeType → { oldHandleId → newHandleId }.
 */
const HANDLE_MIGRATION: Record<string, Record<string, string>> = {
  Sum:                          { InputA: "Inputs[0]", InputB: "Inputs[1]" },
  "Curve:Blend":                { InputA: "Inputs[0]", InputB: "Inputs[1]" },
  "Material:NoiseSelectorMaterial": { InputA: "Inputs[0]", InputB: "Inputs[1]" },
  "Material:NoiseSelector":     { InputA: "Inputs[0]", InputB: "Inputs[1]" },
  ...forTypes("Material", ["SimpleHorizontal", "Striped"], { "Materials[0]": "Material" }),
  // Saved under the editor's own names up to 0.1.8-alpha.6; the game reads the new ones.
  // A name without an index also covers that list: "Providers" moves "Providers[2]".
  ...forTypes("Curve", ["Inverter", "Not", "Clamp", "Floor", "Ceiling", "SmoothFloor", "SmoothCeiling", "SmoothClamp"], { Input: "Curve" }),
  ...forTypes("Curve", ["Multiplier", "Sum", "Min", "Max"], { Inputs: "Curves" }),
  ...forTypes("Curve", ["SmoothMin", "SmoothMax"], { "Inputs[0]": "CurveA", "Inputs[1]": "CurveB" }),
  ...forTypes("Position", ["SimpleHorizontal", "Occurrence", "Offset", "Cache", "FieldFunction", "BaseHeight", "Anchor", "Bound"], { PositionProvider: "Positions" }),
  "Position:Union":             { Providers: "Positions" },
  "Pattern:Floor":              { SubPattern: "Floor" },
  "Pattern:Ceiling":            { SubPattern: "Ceiling" },
  "Pattern:Wall":               { SubPattern: "Wall" },
  ...forTypes("Pattern", ["Offset", "Not"], { SubPattern: "Pattern" }),
  "Pattern:Surface":            { Floor: "Surface", Ceiling: "Medium" },
  ...forTypes("Material", ["DownwardDepth", "UpwardDepth", "DownwardSpace", "UpwardSpace"], { Input: "Material" }),
  "Prop:Offset":                { Input: "Prop" },
  "Prop:Mask":                  { BlockMask: "Mask" },
  "Directionality:Pattern":     { Pattern: "NorthPattern" },
  "Vector:DensityGradient":     { DensityFunction: "Density" },
  "Vector:Cache":               { VectorProvider: "Vector" },
  "Vector:Exported":            { Input: "VectorProvider" },
  "Prop:Density":               { DensityFunction: "Density" },
};

function migrateHandle(nodeType: string, rawType: string, handle: string): string {
  const renamed = (name: string) => HANDLE_MIGRATION[nodeType]?.[name] ?? HANDLE_MIGRATION[rawType]?.[name];
  const [, list, index] = /^(.+)(\[\d+\])$/.exec(handle) ?? [];
  const newList = list && renamed(list);
  return renamed(handle) ?? (newList ? `${newList}${index}` : handle);
}

/** Fields that are known to contain nested V2 assets (density functions, etc.) */
// const NESTED_ASSET_FIELDS = [
//   // Density inputs
//   "Input",
//   "InputA",
//   "InputB",
//   "Source",
//   "Condition",
//   "TrueInput",
//   "FalseInput",
//   "Factor",
//   // Cross-category references
//   "Density",
//   "DensityFunction",
//   "FieldFunction",
//   "Curve",
//   "Pattern",
//   "SubPattern",
//   "PositionProvider",
//   "VectorProvider",
//   "MaterialProvider",
//   "Scanner",
//   "ChildScanner",
//   "Prop",
//   // Material-specific
//   "Solid",
//   "Empty",
//   "Low",
//   "High",
//   // Layer / SpaceAndDepth V2
//   "Layers",
//   "Material",
//   "ThicknessFunctionXZ",
//   // Pattern surface fields
//   "Floor",
//   "Ceiling",
//   "Origin",
//   "Surface",
//   // Assignment
//   "Top",
//   "Bottom",
//   // Coordinates
//   "X",
//   "Y",
//   "Z",
//   "Min",
//   "Max",
// ];

/**
 * Map from parent field name → category prefix for the nested asset.
 * When a nested asset is extracted from one of these fields, its node type
 * gets prefixed with the category so the correct custom node component is used.
 */
const SCHEMA_CATEGORY_PREFIX = CATEGORY_TO_EDITOR_PREFIX;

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

/**
 * Resolve the display type name for a node.
 * Density types use bare names; other categories get "Category:Type" prefixes.
 */
function isConditionSchemaType(assetType: string): boolean {
  // Bare condition types resolve as Density in the bundle; prefixed lookup is authoritative.
  if (getSchemaCategory(`Condition:${assetType}`) === AssetCategory.Condition) {
    return true;
  }
  return getSchemaCategory(assetType) === AssetCategory.Condition;
}

export type ImportGraphCategory = "material" | "density" | "position" | "assignment";

const ROOT_FIELD_IMPORT_CATEGORY: Record<string, ImportGraphCategory> = {
  MaterialProvider: "material",
  Positions: "position",
  Assignments: "assignment",
  Terrain: "density",
  Density: "density",
};

const MATERIAL_NESTED_FIELDS = new Set([
  "TrueInput",
  "FalseInput",
  "InputA",
  "InputB",
  "Input",
  "Solid",
  "Empty",
  "Low",
  "High",
  "Material",
  "Materials",
  "Queue",
]);

export function resolveImportNodeType(
  assetType: string,
  parentFieldName?: string,
  importCategory?: ImportGraphCategory,
): string {
  if (assetType.includes(":")) return assetType;

  // Density graphs reuse bare Type names that also exist under other bundle categories.
  if (importCategory === "density") {
    if (assetType === "Constant") return "Constant";
    if (assetType === "BaseHeight") return "BaseHeight";
  }

  const bareBundlePrefix = editorPrefixFromBareBundleType(assetType);
  const schemaCategory = getSchemaCategory(assetType)
    ?? (bareBundlePrefix ? AssetCategory.Curve : null);

  let prefix = parentFieldName ? FIELD_CATEGORY_PREFIX[parentFieldName] : null;

  // Density Mix under curve nesting is still density Mix, not Curve:Mix.
  if (
    parentFieldName
    && CURVE_NESTING_FIELDS.has(parentFieldName)
    && bundleNodes[assetType]?.category === "Density"
  ) {
    return assetType;
  }
  // Prop Conditional.Condition holds density; material graphs use Condition:* children.
  if (parentFieldName === "Condition") {
    prefix = isConditionSchemaType(assetType) ? "Condition" : "";
  }
  if (
    !prefix
    && importCategory === "material"
    && parentFieldName
    && MATERIAL_NESTED_FIELDS.has(parentFieldName)
  ) {
    prefix = "Material";
  }

  const schemaPrefix =
    bareBundlePrefix
    ?? (schemaCategory ? SCHEMA_CATEGORY_PREFIX[schemaCategory] : null);
  if (prefix) {
    return `${prefix}:${assetType}`;
  }

  if (schemaPrefix) return `${schemaPrefix}:${assetType}`;

  if (NON_DENSITY_BARE_SCHEMA_TYPES.has(assetType)) {
    const fallbackPrefix = editorPrefixFromBareBundleType(assetType)
      ?? (getSchemaCategory(assetType)
        ? SCHEMA_CATEGORY_PREFIX[getSchemaCategory(assetType)!]
        : null);
    if (fallbackPrefix) return `${fallbackPrefix}:${assetType}`;
  }

  return assetType;
}

/** What the game's own node id says a node is ("Sum.Density-…"), for the kinds that share type names. */
const NODE_ID_CATEGORIES: Record<string, AssetCategory> = {
  density: AssetCategory.Density,
  curve: AssetCategory.Curve,
  material: AssetCategory.MaterialProvider,
  pattern: AssetCategory.Pattern,
  position: AssetCategory.PositionProvider,
  scanner: AssetCategory.Scanner,
  vector: AssetCategory.VectorProvider,
  assignment: AssetCategory.Assignment,
  graphpass: AssetCategory.GraphPass,
  prop: AssetCategory.Prop,
  propdistribution: AssetCategory.PropDistribution,
  environment: AssetCategory.EnvironmentProvider,
  tint: AssetCategory.TintProvider,
};

function categoryFromNodeId(asset: V2Asset): AssetCategory | undefined {
  const nodeId = asset.__hytaleNodeId;
  return typeof nodeId === "string" ? NODE_ID_CATEGORIES[inferCategoryFromNodeId(nodeId) ?? ""] : undefined;
}

/**
 * When nothing says what it is: a name shared with a curve is a density unless it
 * holds curves, and so is any density name with an `Inputs` list, which only
 * densities have ("Cache" is also a vector, a position and a curve).
 */
function likelyCategory(asset: V2Asset, parentFieldName?: string): AssetCategory | undefined {
  if ((parentFieldName && FIELD_CATEGORY_PREFIX[parentFieldName]) || !isDensityType(asset.Type)) return undefined;
  if (Array.isArray(asset.Inputs)) return AssetCategory.Density;
  return editorPrefixFromBareBundleType(asset.Type!) === "Curve" && !["Curve", "Curves", "CurveA"].some((key) => key in asset)
    ? AssetCategory.Density
    : undefined;
}

function isDensityType(assetType = ""): boolean {
  return getHandles(assetType).some((handle) => handle.type === "source" && handle.category === AssetCategory.Density);
}

/**
 * The node type an asset has in a place that takes `category`, or null when that
 * does not settle it. Many types share a name across kinds ("Sum" is a density and
 * a curve), so what the parent's port takes is the only sure answer.
 */
function typeForCategory(assetType: string, category: AssetCategory | undefined): string | null {
  if (!category || assetType.includes(":")) return null;
  if (category === AssetCategory.Density) return assetType;
  // Thicknesses connect like materials but are a kind of their own, and "Mix" is only ever a density
  if (category === AssetCategory.MaterialProvider && assetType.endsWith("Thickness")) return null;
  if (category === AssetCategory.Curve && assetType === "Mix") return assetType;
  const prefix = SCHEMA_CATEGORY_PREFIX[category];
  const typeKey = `${prefix}:${assetType}`;
  return prefix && typeKey in HANDLE_REGISTRY ? typeKey : null;
}

const isTypedAsset = (value: unknown): value is V2Asset => typeof value === "object" && value !== null && "Type" in value;

/**
 * The type of an asset whose place does not settle it. Several kinds share a name
 * ("Constant"), and older files carry no id that tells them apart, but only the
 * right kind has a port for each asset inside it.
 */
function typeWithPortsFor(asset: V2Asset, nodeType: string): string {
  const rawType = asset.Type ?? "";
  const held = Object.entries(asset)
    .filter(([key, value]) => key !== "Inputs" && !key.startsWith("$") && (Array.isArray(value) ? isTypedAsset(value[0]) : isTypedAsset(value)))
    .map(([key, value]) => (Array.isArray(value) ? `${key}[0]` : key));
  const fits = (type: string) => held.every((handle) => findHandleDef(type, migrateHandle(type, rawType, handle)));
  if (held.length === 0 || fits(nodeType)) return nodeType;
  return Object.values(SCHEMA_CATEGORY_PREFIX).map((prefix) => `${prefix}:${rawType}`).find((type) => type in HANDLE_REGISTRY && fits(type)) ?? nodeType;
}

/**
 * Convert a V2 JSON asset into React Flow nodes and edges.
 * Nested assets become separate nodes connected by edges.
 */
export function jsonToGraph(json: V2Asset, startX = 0, startY = 0, idPrefix = "graph", rootParentField?: string): GraphResult {
  let localCounter = 0;
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const usedIds = new Set<string>();
  const importCategory = rootParentField
    ? ROOT_FIELD_IMPORT_CATEGORY[rootParentField]
    : undefined;

  function rootCategory(asset: V2Asset): AssetCategory | undefined {
    return importCategory === "density" && isDensityType(asset.Type) ? AssetCategory.Density : undefined;
  }

  function nextId(): string {
    return `${idPrefix}_${++localCounter}`;
  }

  function processAsset(asset: V2Asset, x: number, y: number, parentFieldName?: string, category?: AssetCategory): string {
    // Use preserved Hytale $NodeId when available so positions from
    // $NodeEditorMetadata can be matched; fall back to auto-generated ID.
    // Some of the game's files use one ID for several nodes, which would merge
    // them into one, so only the first keeps it.
    const hytaleId = (asset as Record<string, unknown>).__hytaleNodeId as string | undefined;
    const nodeId = hytaleId && !usedIds.has(hytaleId) ? hytaleId : nextId();
    usedIds.add(nodeId);
    const fields: Record<string, unknown> = {};
    let childIndex = 0;
    const rawType = asset.Type ?? "unknown";

    // Detect vector constant: bare "Constant" with vector-shaped Value {x, y, z}.
    // Density constants always have numeric Values; vector constants have object Values.
    const isVectorValue =
      rawType === "Constant" &&
      asset.Value != null &&
      typeof asset.Value === "object" &&
      !Array.isArray(asset.Value) &&
      "x" in (asset.Value as Record<string, unknown>);
    const namedType = isVectorValue
      ? "Vector:Constant"
      : typeForCategory(rawType, category ?? categoryFromNodeId(asset) ?? likelyCategory(asset, parentFieldName)) ?? resolveImportNodeType(rawType, parentFieldName, importCategory);
    const nodeType = category ? namedType : typeWithPortsFor(asset, namedType);

    for (const [key, stored] of Object.entries(asset)) {
      // A single input saved without its list
      const value = key === "Inputs" && isTypedAsset(stored) ? [stored] : stored;
      if (key === "Type" || key === "__hytaleNodeId") continue;

      // Restore disconnected subtrees as independent roots (no edge to parent)
      if (key === "$DisconnectedTrees" && Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
          const tree = value[i] as V2Asset;
          processAsset(tree, x + 400, y + i * 300, undefined, rootCategory(tree));
        }
        continue;
      }

      // Check if this field is a nested asset
      if (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value) &&
        "Type" in (value as Record<string, unknown>)
      ) {
        const targetHandle = migrateHandle(nodeType, rawType, key);
        const childId = processAsset(value as V2Asset, x - 300, y + childIndex * 150, targetHandle.replace(/\[\d+\]$/, ""), findHandleDef(nodeType, targetHandle)?.category);
        edges.push({
          id: `edge_${childId}_${nodeId}`,
          source: childId,
          sourceHandle: "output",
          target: nodeId,
          targetHandle,
        });
        childIndex++;
      } else if (
        Array.isArray(value) &&
        value.length > 0 &&
        typeof value[0] === "object" &&
        value[0] !== null &&
        "Type" in value[0]
      ) {
        // Array of nested assets (e.g., Inputs for Sum)
        // The named-handle mapping is applied in two places: hytaleToInternal
        // decides whether to keep `Inputs` as an array, and this decides the
        // edge handles. Both must agree, so the keyed-MultiMix exemption is
        // repeated here — object-shaped Keys with a DensityIndex mean the
        // inputs are positional: the densities in order, then the selector.
        const keys = (asset as Record<string, unknown>).Keys;
        const hasKeyedInputs =
          Array.isArray(keys)
          && keys.length > 0
          && typeof keys[0] === "object"
          && keys[0] !== null
          && "DensityIndex" in (keys[0] as object);
        // The names belong to density types; a curve can share one ("Inverter").
        const namedHandles =
          key === "Inputs" && !hasKeyedInputs && !nodeType.startsWith("Curve:") ? HYTALE_ARRAY_TO_NAMED[rawType] : undefined;
        for (let i = 0; i < value.length; i++) {
          const fileHandle = hasKeyedInputs && key === "Inputs"
            ? (i === value.length - 1 ? "Selector" : `Densities[${i}]`)
            : namedHandles?.[i] ?? `${key}[${i}]`;
          const targetHandle = migrateHandle(nodeType, rawType, fileHandle);
          const childId = processAsset(value[i] as V2Asset, x - 300, y + childIndex * 150, targetHandle.replace(/\[\d+\]$/, ""), findHandleDef(nodeType, targetHandle)?.category);
          edges.push({
            id: `edge_${childId}_${nodeId}`,
            source: childId,
            sourceHandle: "output",
            target: nodeId,
            targetHandle,
          });
          childIndex++;
        }
      } else {
        fields[key] = value;
      }
    }

    nodes.push({
      id: nodeId,
      type: nodeType,
      position: { x, y },
      data: {
        type: rawType,
        fields,
      },
    });

    return nodeId;
  }

  processAsset(json, startX, startY, rootParentField, rootCategory(json));
  return { nodes, edges };
}
