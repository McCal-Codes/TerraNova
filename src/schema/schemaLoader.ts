/**
 * Schema-driven node metadata loader.
 * Reads the terranova-bundle.json and provides typed accessors
 * for handles, defaults, constraints, and descriptions.
 *
 * Existing hardcoded registries (handleRegistry, defaults, constraints,
 * fieldDescriptions) take precedence — this module fills gaps for
 * node types not yet manually registered.
 */

import bundleJson from "../data/terranova-bundle.json";
import registryNodesJson from "../data/hytale-update6-nodes.json";
import type { HandleDef } from "@/nodes/shared/handles";
import {
  expectedBundleCategory,
  SHORT_TO_FULL_PREFIX,
  toEditorTypeKey,
} from "./categoryPrefixes";
import { AssetCategory } from "./types";
import type { FieldConstraint } from "./validation";

/* ── Bundle types ─────────────────────────────────────────────────── */

interface BundleField {
  type: string;
  required?: boolean;
  default?: unknown;
  description?: string;
  min?: number;
  max?: number;
  enum?: string[];
}

interface BundlePort {
  id: string;
  handleType: string;
  label: string;
  description?: string;
}

interface BundleNode {
  nodeType: string;
  displayName: string;
  category: string;
  subcategory: string;
  description: string;
  fields: Record<string, BundleField>;
  inputs: BundlePort[];
  outputs: BundlePort[];
  isSubType?: boolean;
  /** Present on definitions generated from Hytale's asset registry. */
  derivedFrom?: string;
}

/* ── Exported types for new accessors ────────────────────────────── */

export interface HandleInfo {
  id: string;
  handleType: string;
  label: string;
}

export interface FieldDef {
  name: string;
  type: string;
  default: unknown;
  required?: boolean;
  min?: number;
  max?: number;
  enum?: string[];
}

const curatedNodes = (bundleJson as { nodes: Record<string, BundleNode> }).nodes;

/**
 * Node definitions derived from Hytale's own asset registry
 * (`scripts/extract-hytale-schema.mjs`). They cover every registered type,
 * including the ones the curated bundle never had entries for.
 *
 * Curated entries win on conflict. They carry things the codec cannot: prose
 * descriptions, subcategories, and semantic port names — `Mix` reads as
 * a/b/factor in the editor while the codec only knows an `Inputs` array.
 * Derived entries fill the gap rather than overwrite that work.
 */
const registryNodes = (registryNodesJson as { nodes: Record<string, BundleNode> }).nodes;

const nodes: Record<string, BundleNode> = { ...registryNodes, ...curatedNodes };

// The generated entry lists Min and Max beside Delimiters, but they belong to
// each range inside it. Left in, a new node would carry two fields the game has
// no use for.
const positionFilter = nodes["PositionProvider:FieldFunction"];
if (positionFilter) {
  nodes["PositionProvider:FieldFunction"] = {
    ...positionFilter,
    fields: Object.fromEntries(
      Object.entries(positionFilter.fields).filter(([name]) => name !== "Min" && name !== "Max"),
    ),
  };
}

// The game reads these older fields only when there is no Offset, and the editor always writes one.
const positionOffset = nodes["PositionProvider:Offset"];
if (positionOffset) {
  nodes["PositionProvider:Offset"] = { ...positionOffset, fields: { Offset: positionOffset.fields.Offset } };
}

// The editor holds the game's `Vector` as `Value`, like its other constants.
const constantVector = nodes["VectorProvider:Constant"];
if (constantVector?.fields.Vector) {
  nodes["VectorProvider:Constant"] = { ...constantVector, fields: { Value: constantVector.fields.Vector } };
}

/** "Type.Field" of every port the game reads a vector provider from. */
const vectorProviderPorts = new Set(
  Object.values(registryNodes).flatMap((node) =>
    node.inputs
      .filter((port) => port.handleType === "VectorProvider")
      .map((port) => `${node.nodeType}.${port.id}`)),
);

/**
 * Whether a field takes a vector provider (a typed node) rather than a plain
 * X/Y/Z point. The same constant is written differently for the two.
 */
export function takesVectorProvider(bareType: string, field: string): boolean {
  return vectorProviderPorts.has(`${bareType}.${field}`);
}

function nodeMatchesExpectedCategory(node: BundleNode, typeKey: string): boolean {
  const expected = expectedBundleCategory(typeKey);
  if (!expected) return true;
  return node.category === expected;
}

/**
 * Resolve a node type key to a bundle key.
 * Tries the key as-is first, then attempts alternative prefix mappings.
 * Bare-name fallback only applies when the bundle entry's category matches
 * the editor prefix (avoids Material:Constant resolving to TintProvider:Constant).
 */
function resolveNodeKey(typeKey: string): BundleNode | undefined {
  const direct = nodes[typeKey];
  if (direct && nodeMatchesExpectedCategory(direct, typeKey)) return direct;

  // Try expanding short prefix to full category prefix
  for (const [short, full] of Object.entries(SHORT_TO_FULL_PREFIX)) {
    if (typeKey.startsWith(short)) {
      const fullKey = full + typeKey.slice(short.length);
      const node = nodes[fullKey];
      if (node && nodeMatchesExpectedCategory(node, typeKey)) return node;
    }
  }

  // Try bare name (strip prefix) — some bundle entries use flat keys
  const colonIdx = typeKey.indexOf(":");
  if (colonIdx >= 0) {
    const bare = typeKey.slice(colonIdx + 1);
    const node = nodes[bare];
    if (node && nodeMatchesExpectedCategory(node, typeKey)) return node;
  } else {
    const node = nodes[typeKey];
    if (node && nodeMatchesExpectedCategory(node, typeKey)) return node;
  }

  return undefined;
}

/* ── Category mapping ─────────────────────────────────────────────── */

const HANDLE_TYPE_TO_CATEGORY: Record<string, AssetCategory> = {
  Density: AssetCategory.Density,
  Curve: AssetCategory.Curve,
  MaterialProvider: AssetCategory.MaterialProvider,
  Pattern: AssetCategory.Pattern,
  PositionProvider: AssetCategory.PositionProvider,
  Prop: AssetCategory.Prop,
  Scanner: AssetCategory.Scanner,
  Assignment: AssetCategory.Assignment,
  VectorProvider: AssetCategory.VectorProvider,
  EnvironmentProvider: AssetCategory.EnvironmentProvider,
  TintProvider: AssetCategory.TintProvider,
  BlockMask: AssetCategory.BlockMask,
  Directionality: AssetCategory.Directionality,
  PropDistribution: AssetCategory.PropDistribution,
  Biome: AssetCategory.Biome,
  WorldStructure: AssetCategory.WorldStructure,
  Framework: AssetCategory.Framework,
  Condition: AssetCategory.Condition,
  Layer: AssetCategory.Layer,
  PointGenerator: AssetCategory.PointGenerator,
  Terrain: AssetCategory.Terrain,
  CaveGenerator: AssetCategory.CaveGenerator,
  Generator: AssetCategory.Generator,
  Noise: AssetCategory.Noise,
  ContentPredicate: AssetCategory.ContentPredicate,
  DistanceFunction: AssetCategory.DistanceFunction,
  ContentSupplier: AssetCategory.ContentSupplier,
  ReturnType: AssetCategory.ReturnType,
  GraphPass: AssetCategory.GraphPass,
  NodeSelector: AssetCategory.NodeSelector,
  NodeAction: AssetCategory.NodeAction,
  EdgeSelector: AssetCategory.EdgeSelector,
  EdgeAction: AssetCategory.EdgeAction,
};

function mapCategory(handleType: string): AssetCategory {
  const cat = HANDLE_TYPE_TO_CATEGORY[handleType];
  if (!cat) {
    console.warn(`schemaLoader: unknown handleType "${handleType}", defaulting to Density`);
    return AssetCategory.Density;
  }
  return cat;
}

/* ── Public accessors ─────────────────────────────────────────────── */

/**
 * Get handle definitions from the schema bundle.
 * Returns null if the node type isn't in the bundle.
 */
export function getSchemaHandles(nodeType: string): HandleDef[] | null {
  const node = resolveNodeKey(nodeType);
  if (!node) return null;

  const handles: HandleDef[] = [];

  for (const inp of node.inputs) {
    handles.push({
      id: inp.id,
      label: inp.label,
      type: "target",
      category: mapCategory(inp.handleType),
    });
  }

  for (const out of node.outputs) {
    handles.push({
      id: out.id,
      label: out.label,
      type: "source",
      category: mapCategory(out.handleType),
    });
  }

  // Ensure at least one output if none specified
  if (handles.filter((h) => h.type === "source").length === 0) {
    handles.push({
      id: "output",
      label: "Output",
      type: "source",
      category: mapCategory(node.category),
    });
  }

  return handles;
}

/**
 * Get default field values from the schema bundle.
 * Returns null if the node type isn't in the bundle.
 */
export function getSchemaDefaults(nodeType: string): Record<string, unknown> | null {
  const node = resolveNodeKey(nodeType);
  if (!node) return null;

  const defaults: Record<string, unknown> = {};
  for (const [fieldName, field] of Object.entries(node.fields)) {
    if (field.default !== undefined && field.default !== null) {
      defaults[fieldName] = field.default;
    }
  }
  return defaults;
}

/**
 * Get field constraints from the schema bundle.
 * Returns null if the node type isn't in the bundle.
 */
export function getSchemaConstraints(nodeType: string): Record<string, FieldConstraint> | null {
  const node = resolveNodeKey(nodeType);
  if (!node) return null;

  const constraints: Record<string, FieldConstraint> = {};
  for (const [fieldName, field] of Object.entries(node.fields)) {
    const constraint: FieldConstraint = {};
    if (field.required) {
      constraint.required = true;
      constraint.message = `${nodeType} requires ${fieldName}`;
    }
    if (field.min !== undefined) {
      constraint.min = field.min;
    }
    if (field.max !== undefined) {
      constraint.max = field.max;
    }
    if (Object.keys(constraint).length > 0) {
      constraints[fieldName] = constraint;
    }
  }
  return Object.keys(constraints).length > 0 ? constraints : null;
}

/**
 * Get field descriptions from the schema bundle.
 * Returns null if the node type isn't in the bundle.
 */
export function getSchemaDescriptions(nodeType: string): Record<string, string> | null {
  const node = resolveNodeKey(nodeType);
  if (!node) return null;

  const descriptions: Record<string, string> = {};
  for (const [fieldName, field] of Object.entries(node.fields)) {
    if (field.description) {
      descriptions[fieldName] = field.description;
    }
  }
  return Object.keys(descriptions).length > 0 ? descriptions : null;
}

/**
 * Get the description for a specific port (input/output) on a node.
 */
export function getSchemaPortDescription(nodeType: string, portId: string): string | null {
  const node = resolveNodeKey(nodeType);
  if (!node) return null;

  for (const inp of node.inputs) {
    if (inp.id === portId) return inp.description ?? null;
  }
  for (const out of node.outputs) {
    if (out.id === portId) return out.description ?? null;
  }
  return null;
}

/**
 * Get the node description from the schema bundle.
 */
export function getSchemaNodeDescription(nodeType: string): string | null {
  return resolveNodeKey(nodeType)?.description ?? null;
}

/**
 * Get all node types defined in the schema bundle.
 */
export function getAllSchemaTypes(): string[] {
  return Object.keys(nodes);
}

/**
 * Whether this palette entry stands for an enum value rather than a node — a
 * CellNoise return type, a distance function. They are expected to have no
 * registration of their own.
 */
export function isSubTypeNode(nodeType: string): boolean {
  return resolveNodeKey(nodeType)?.isSubType === true;
}

/**
 * Whether this type's definition came from the registry generator rather than
 * from the curated bundle.
 *
 * The distinction matters for defaults. A curated default is a value someone
 * chose as a good starting point; a derived one is whatever the Java field
 * happened to be initialised to, which is often the inert value — a Jitter of
 * 0, an empty Seed. So a derived definition must not outrank the hand-written
 * defaults the way a curated one does.
 */
export function isDerivedSchemaNode(nodeType: string): boolean {
  const node = resolveNodeKey(nodeType);
  return node !== undefined && "derivedFrom" in node;
}

/**
 * Whether the schema knows this node type at all.
 *
 * Distinct from having a bespoke React component: most types render through
 * GenericNode, driven entirely by their schema fields and handles. Diagnostics
 * should ask this rather than looking in the component registry, or every
 * generically-rendered node reports itself as unknown.
 */
export function hasSchemaNode(nodeType: string): boolean {
  return resolveNodeKey(nodeType) !== undefined;
}

/**
 * Get the category of a node type from the schema bundle.
 */
export function getSchemaCategory(nodeType: string): AssetCategory | null {
  const node = resolveNodeKey(nodeType);
  if (!node) return null;
  return HANDLE_TYPE_TO_CATEGORY[node.category] ?? null;
}

/**
 * Get bridge info: which categories a node bridges between.
 * Returns null if the node is not a bridge type.
 */
export function getSchemaBridgeInfo(nodeType: string): { from: AssetCategory; to: AssetCategory } | null {
  const node = resolveNodeKey(nodeType);
  if (!node) return null;

  const nodeCategory = mapCategory(node.category);
  const inputCategories = new Set(node.inputs.map((i) => mapCategory(i.handleType)));

  // A bridge node is one that accepts inputs from a different category than its own
  for (const inputCat of inputCategories) {
    if (inputCat !== nodeCategory) {
      return { from: nodeCategory, to: inputCat };
    }
  }
  return null;
}

/* ── Primary-source accessors ────────────────────────────────────── */

/**
 * Get default field values for a node type.
 * Returns `{}` if the type is not found in the bundle.
 */
export function getNodeDefaults(typeKey: string): Record<string, unknown> {
  const node = resolveNodeKey(typeKey);
  if (!node) return {};

  const defaults: Record<string, unknown> = {};
  for (const [fieldName, field] of Object.entries(node.fields)) {
    if (field.default !== undefined && field.default !== null) {
      defaults[fieldName] = field.default;
    }
  }
  return defaults;
}

/**
 * Get min/max/required constraints for each field of a node type.
 * Returns `{}` if the type is not found or has no constrained fields.
 */
export function getNodeConstraints(typeKey: string): Record<string, FieldConstraint> {
  const node = resolveNodeKey(typeKey);
  if (!node) return {};

  const constraints: Record<string, FieldConstraint> = {};
  for (const [fieldName, field] of Object.entries(node.fields)) {
    const constraint: FieldConstraint = {};
    if (field.required) {
      constraint.required = true;
    }
    if (field.min !== undefined) {
      constraint.min = field.min;
    }
    if (field.max !== undefined) {
      constraint.max = field.max;
    }
    if (Object.keys(constraint).length > 0) {
      constraints[fieldName] = constraint;
    }
  }
  return constraints;
}

/**
 * Get the input and output handle definitions for a node type.
 * Returns `{ inputs: [], outputs: [] }` if the type is not found.
 */
export function getNodeHandles(typeKey: string): { inputs: HandleInfo[]; outputs: HandleInfo[] } {
  const node = resolveNodeKey(typeKey);
  if (!node) return { inputs: [], outputs: [] };

  const inputs: HandleInfo[] = node.inputs.map((inp) => ({
    id: inp.id,
    handleType: inp.handleType,
    label: inp.label,
  }));

  const outputs: HandleInfo[] = node.outputs.map((out) => ({
    id: out.id,
    handleType: out.handleType,
    label: out.label,
  }));

  return { inputs, outputs };
}

/** Legacy field rows for types missing from the bundle (no import from defaults — avoids init cycle). */
const LEGACY_MATERIAL_STRING_FIELD: FieldDef[] = [
  { name: "Material", type: "string", default: "Rock_Lime_Cobble" },
];

const LEGACY_DENSITY_VALUE_FIELD: FieldDef[] = [
  { name: "Value", type: "number", default: 0.0 },
];

const LEGACY_IMPORTED_NAME_FIELD: FieldDef[] = [
  { name: "Name", type: "string", default: "" },
];

const LEGACY_NODE_FIELDS: Record<string, FieldDef[]> = {
  Constant: LEGACY_DENSITY_VALUE_FIELD,
  "Material:Constant": LEGACY_MATERIAL_STRING_FIELD,
  "Material:Solid": LEGACY_MATERIAL_STRING_FIELD,
  "Material:Imported": LEGACY_IMPORTED_NAME_FIELD,
  "MaterialProvider:Constant": LEGACY_MATERIAL_STRING_FIELD,
  "MaterialProvider:Solid": LEGACY_MATERIAL_STRING_FIELD,
  "MaterialProvider:Imported": LEGACY_IMPORTED_NAME_FIELD,
};

function legacyFieldDefs(typeKey: string): FieldDef[] {
  if (LEGACY_NODE_FIELDS[typeKey]) return LEGACY_NODE_FIELDS[typeKey];
  for (const [short, full] of Object.entries(SHORT_TO_FULL_PREFIX)) {
    if (typeKey.startsWith(short)) {
      const fullKey = full + typeKey.slice(short.length);
      if (LEGACY_NODE_FIELDS[fullKey]) return LEGACY_NODE_FIELDS[fullKey];
    }
  }
  const colonIdx = typeKey.indexOf(":");
  const bare = colonIdx >= 0 ? typeKey.slice(colonIdx + 1) : typeKey;
  if (bare === "Imported" || bare === "Exported") return LEGACY_IMPORTED_NAME_FIELD;
  return [];
}

/**
 * Get ordered field definitions for a node type.
 * Returns `[]` if the type is not found or has no fields.
 */
export function getNodeFields(typeKey: string): FieldDef[] {
  const node = resolveNodeKey(typeKey);
  if (!node) return legacyFieldDefs(typeKey);

  return Object.entries(node.fields).map(([name, field]) => {
    const def: FieldDef = {
      name,
      type: field.type,
      default: field.default ?? undefined,
    };
    if (field.required !== undefined) def.required = field.required;
    if (field.min !== undefined) def.min = field.min;
    if (field.max !== undefined) def.max = field.max;
    if (field.enum !== undefined) def.enum = field.enum;
    return def;
  });
}

/**
 * Check whether a type key corresponds to a registered (non-sub-type) node.
 */
export function isRegisteredNodeType(typeKey: string): boolean {
  const node = resolveNodeKey(typeKey);
  if (!node) return false;
  return node.isSubType !== true;
}

/**
 * Get all registered (non-sub-type) node type keys from the bundle,
 * normalized to editor-facing short prefixes (e.g. "Material:" instead
 * of "MaterialProvider:").
 */
export function getAllNodeTypes(): string[] {
  return Object.entries(nodes)
    .filter(([, node]) => node.isSubType !== true)
    .map(([key]) => toEditorTypeKey(key));
}
