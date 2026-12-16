import type { Node, Edge } from "@xyflow/react";
import type { EvaluatedPosition } from "../positionEvaluator";
import { getCurveEvaluator, normalizePoints, evalManual } from "../curveEvaluators";
import { evaluateVectorProvider, vec3Normalize, vec3Length } from "../vectorEvaluator";
import {
  createHytaleNoise2D, createHytaleNoise3D,
  createHytaleNoise2DWithGradient, createHytaleNoise3DWithGradient,
} from "../hytaleNoise";
import { mulberry32 } from "./prng";
import { deriveNodeSeed, worldSeedKey } from "./javaRandom";
import { voronoiNoise2D, voronoiNoise3D } from "./voronoiNoise";
import { findDensityRoot, getNodeType, UNSUPPORTED_TYPES } from "./evalTypes";
import { buildAllHandlers } from "./handlers";
import { createCaveGraphEngine, type CaveGraphEngine, type GraphSample } from "./caveGraph";
import type { FrameworkPositions, PositionEnumerator } from "./gamePositions";

/* ── Types ────────────────────────────────────────────────────────── */

export interface DensityGridResult {
  values: Float32Array;
  minValue: number;
  maxValue: number;
  /** 2nd percentile value for robust normalization */
  p02Value: number;
  /** 98th percentile value for robust normalization */
  p98Value: number;
}

import type { DensityExportMap } from "@/utils/densityExportRegistry";

export interface EvaluationOptions {
  contentFields?: Record<string, number>;
  /** Cross-file density exports keyed by ExportAs / Imported Name. */
  externalDensityExports?: DensityExportMap;
  /**
   * Root key of the SeedBox chain — in-game this is the world's seed.
   *
   * V2 derives a node's integer seed as
   * `new FastRandom((parentKey + nodeSeedKey).hashCode()).nextInt()`, so the same
   * node renders a different world under a different root. Defaults to "", which
   * matches an unseeded root rather than skipping the derivation.
   */
  worldSeed?: string;
  /**
   * Prepared graph generator assets by name (see `prepareGraphGenerator`).
   * When given, `Graph` nodes carve an approximate cave network; without it
   * they read their background value.
   */
  graphGenerators?: Record<string, unknown>;
  /** Set by the cave graph engine on the contexts of its content densities. */
  graphSample?: GraphSample;
  /**
   * Position lists the world structure defines under `Framework`, by name
   * (see `frameworkPositionsOf`). Lets `PositionsCellNoise` place its cells
   * where the game does when it names one of them.
   */
  frameworkPositions?: FrameworkPositions;
}

export interface EvaluationContext {
  rootId: string;
  evaluate: (nodeId: string, x: number, y: number, z: number) => number;
  clearMemo: () => void;
  contentFields?: Record<string, number>;
}

/** Shared evaluation state passed to every handler. */
export interface EvalCtx {
  // Core evaluation
  evaluate: (nodeId: string, x: number, y: number, z: number) => number;
  getInput: (inputs: Map<string, string>, handle: string, x: number, y: number, z: number) => number;

  // Curve helpers
  applyCurve: (curveHandleName: string, inputVal: number, inputs: Map<string, string>) => number;
  evaluateCurveSpec: (curveType: string, curveFields: Record<string, unknown>, inputVal: number) => number;
  applySpline: (fields: Record<string, unknown>, inputVal: number) => number;

  // Noise caches
  getNoise2D: (seed: number) => (x: number, y: number) => number;
  getNoise3D: (seed: number) => (x: number, y: number, z: number) => number;
  getVoronoi2D: (seed: number, cellType?: string, jitter?: number, returnType?: string, distanceFunction?: string) => (x: number, y: number) => number;
  getVoronoi3D: (seed: number, cellType?: string, jitter?: number, returnType?: string, distanceFunction?: string) => (x: number, y: number, z: number) => number;

  // Gradient noise (with analytic derivatives)
  createNoise2DWithGradient: (seed: number) => (x: number, y: number) => { value: number; dx: number; dy: number };
  createNoise3DWithGradient: (seed: number) => (x: number, y: number, z: number) => { value: number; dx: number; dy: number; dz: number };

  // Content fields
  contentFields: Record<string, number>;

  // Mutable context state
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  anchorSet: boolean;
  switchState: number;
  cellWallDist: number;
  cellHash: number;
  cellCenterX: number;
  cellCenterY: number;
  cellCenterZ: number;

  // Graph data
  nodeById: Map<string, Node>;
  inputEdges: Map<string, Map<string, string>>;

  /** Nested evaluators for Imported references resolved from external density files. */
  externalExports: Map<string, EvaluationContext>;
  externalExportGraphs?: DensityExportMap;
  /** Cycle guard while lazily resolving external imports. */
  importResolving: Set<string>;
  resolveExternalImport: (name: string) => EvaluationContext | null;

  // Memoization cache
  memoCache: Map<string, number>;

  /** Approximate cave networks for `Graph` nodes; absent unless generators were supplied. */
  caveGraphs?: CaveGraphEngine;
  /** Present while evaluating a graph content density. */
  graphSample?: GraphSample;

  // Vector evaluation
  evaluateVectorProvider: typeof evaluateVectorProvider;
  vec3Normalize: typeof vec3Normalize;
  vec3Length: typeof vec3Length;

  // Re-export for handlers
  hashSeed: (seed: string | number | undefined) => number;

  /** Lazy cache for position-warp preview (PositionsPinch / PositionsTwist). */
  positionListCache?: Map<string, EvaluatedPosition[]>;

  /** World structure position lists a `Framework` position node can name. */
  frameworkPositions?: FrameworkPositions;
  /** Compiled game position layouts by source node id; null = not reproducible. */
  positionEnumerators: Map<string, PositionEnumerator | null>;
}

export type NodeHandler = (
  ctx: EvalCtx,
  fields: Record<string, unknown>,
  inputs: Map<string, string>,
  x: number, y: number, z: number,
) => number;

/* ── Factory ──────────────────────────────────────────────────────── */

/**
 * Density types whose game asset calls `DensityAsset.buildInputs(argument, true)`,
 * which leaves skipped inputs out of the list, so a skipped factor does not turn a
 * product into 0. Every other type builds a skipped input as a constant 0.
 * `Mix` is one of them too, but has named inputs here and is handled on its own.
 */
const OMITS_SKIPPED_INPUTS = new Set(["Sum", "Multiplier", "Min", "Max", "MultiMix", "Selector", "And", "Or", "Nor", "Xor"]);

function isSkipped(node: Node | undefined): boolean {
  return (node?.data as { fields?: Record<string, unknown> } | undefined)?.fields?.Skip === true;
}

/**
 * The same inputs with the skipped ones gone and the later ones moved up. A MultiMix's
 * densities and selector are one list in the file, so the last one left is the selector.
 */
function withoutSkippedInputs(inputs: Map<string, string>, nodeById: Map<string, Node>): Map<string, string> {
  const densities = [...inputs.keys()].filter((handle) => /^Densities\[\d+\]$/.test(handle))
    .sort((a, b) => Number(a.slice(10, -1)) - Number(b.slice(10, -1)));
  if (densities.length > 0 && inputs.has("Selector")) {
    const order = [...densities, "Selector"].map((handle) => inputs.get(handle)!);
    const left = order.filter((source) => !isSkipped(nodeById.get(source)));
    if (left.length === order.length) return inputs;
    const selector = left.pop();
    const moved = new Map(left.map((source, index): [string, string] => [`Densities[${index}]`, source]));
    return selector ? moved.set("Selector", selector) : moved;
  }
  const kept = new Map<string, string>();
  const listed: { index: number; source: string }[] = [];
  for (const [handle, source] of inputs) {
    const match = /^Inputs\[(\d+)\]$/.exec(handle);
    if (!match) kept.set(handle, source);
    else if (!isSkipped(nodeById.get(source))) listed.push({ index: Number(match[1]), source });
  }
  if (listed.length + kept.size === inputs.size) return inputs;
  listed.sort((a, b) => a.index - b.index).forEach(({ source }, index) => kept.set(`Inputs[${index}]`, source));
  return kept;
}

export function createEvaluationContext(
  nodes: Node[],
  edges: Edge[],
  rootNodeId?: string,
  options?: EvaluationOptions,
): EvaluationContext | null {
  if (nodes.length === 0) return null;

  let root: Node | null = null;
  if (rootNodeId) {
    root = nodes.find((nd) => nd.id === rootNodeId) ?? null;
  }
  if (!root) {
    root = findDensityRoot(nodes, edges);
  }
  if (!root) return null;

  // Build inputEdges: targetId → Map<handleId, sourceId>
  const inputEdges = new Map<string, Map<string, string>>();
  for (const e of edges) {
    const map = inputEdges.get(e.target) ?? new Map<string, string>();
    const handle = e.targetHandle ?? "Input";
    map.set(handle, e.source);
    inputEdges.set(e.target, map);
  }

  const nodeById = new Map(nodes.map((nd) => [nd.id, nd]));
  for (const [nodeId, inputs] of inputEdges) {
    const node = nodeById.get(nodeId);
    if (node && OMITS_SKIPPED_INPUTS.has(getNodeType(node))) inputEdges.set(nodeId, withoutSkippedInputs(inputs, nodeById));
  }
  const contentFields = options?.contentFields ?? {};
  const worldSeed = worldSeedKey(options?.worldSeed ?? "");

  /**
   * Resolve a node's Seed field to the integer the game would hand its noise field.
   *
   * Not the plain string hash: SeedBox concatenates the key path and then runs it
   * through one FastRandom draw. A numeric Seed goes through the identical path,
   * because SeedBox(int) stores Integer.toString(i) as its key.
   */
  const hashSeed = (seed: string | number | undefined): number =>
    deriveNodeSeed(worldSeed, seed === undefined || seed === null ? "" : String(seed));

  // Noise caches
  const noise2DCache = new Map<number, (x: number, y: number) => number>();
  const noise3DCache = new Map<number, (x: number, y: number, z: number) => number>();
  const voronoi2DCache = new Map<string, (x: number, y: number) => number>();
  const voronoi3DCache = new Map<string, (x: number, y: number, z: number) => number>();

  function getNoise2D(seed: number): (x: number, y: number) => number {
    let fn = noise2DCache.get(seed);
    if (!fn) {
      fn = createHytaleNoise2D(seed);
      noise2DCache.set(seed, fn);
    }
    return fn;
  }

  function getNoise3D(seed: number): (x: number, y: number, z: number) => number {
    let fn = noise3DCache.get(seed);
    if (!fn) {
      fn = createHytaleNoise3D(seed);
      noise3DCache.set(seed, fn);
    }
    return fn;
  }

  function getVoronoi2D(seed: number, cellType: string = "Euclidean", jitter: number = 1.0, returnType: string = "Distance", distanceFunction: string = "Euclidean"): (x: number, y: number) => number {
    const key = `${seed}:${cellType}:${jitter}:${returnType}:${distanceFunction}`;
    let fn = voronoi2DCache.get(key);
    if (!fn) {
      const rng = mulberry32(seed);
      fn = voronoiNoise2D(rng, cellType, jitter, returnType, distanceFunction, seed);
      voronoi2DCache.set(key, fn);
    }
    return fn;
  }

  function getVoronoi3D(seed: number, cellType: string = "Euclidean", jitter: number = 1.0, returnType: string = "Distance", distanceFunction: string = "Euclidean"): (x: number, y: number, z: number) => number {
    const key = `${seed}:${cellType}:${jitter}:${returnType}:${distanceFunction}`;
    let fn = voronoi3DCache.get(key);
    if (!fn) {
      const rng = mulberry32(seed);
      fn = voronoiNoise3D(rng, cellType, jitter, returnType, distanceFunction, seed);
      voronoi3DCache.set(key, fn);
    }
    return fn;
  }

  const memoCache = new Map<string, number>();
  const visiting = new Set<string>();

  const externalExports = new Map<string, EvaluationContext>();
  const importResolving = new Set<string>();
  const externalExportGraphs = options?.externalDensityExports;

  function resolveExternalImport(name: string): EvaluationContext | null {
    const cached = externalExports.get(name);
    if (cached) return cached;
    const graph = externalExportGraphs?.[name];
    if (!graph?.nodes?.length) return null;
    if (importResolving.has(name)) return null;
    importResolving.add(name);
    const created = createEvaluationContext(graph.nodes, graph.edges, undefined, {
      contentFields,
      worldSeed: options?.worldSeed,
      externalDensityExports: externalExportGraphs,
      graphGenerators: options?.graphGenerators,
      frameworkPositions: options?.frameworkPositions,
    });
    importResolving.delete(name);
    if (created) {
      externalExports.set(name, created);
      return created;
    }
    return null;
  }

  // Build handler map
  const handlers = buildAllHandlers();

  // Build the context object
  const ctx: EvalCtx = {
    evaluate,
    getInput,
    applyCurve,
    evaluateCurveSpec,
    applySpline,
    getNoise2D,
    getNoise3D,
    getVoronoi2D,
    getVoronoi3D,
    createNoise2DWithGradient: createHytaleNoise2DWithGradient,
    createNoise3DWithGradient: createHytaleNoise3DWithGradient,
    contentFields,
    anchorX: 0,
    anchorY: 0,
    anchorZ: 0,
    anchorSet: false,
    switchState: 0,
    cellWallDist: Infinity,
    cellHash: 0,
    cellCenterX: 0,
    cellCenterY: 0,
    cellCenterZ: 0,
    nodeById,
    inputEdges,
    externalExports,
    externalExportGraphs,
    importResolving,
    resolveExternalImport,
    memoCache,
    frameworkPositions: options?.frameworkPositions,
    positionEnumerators: new Map(),
    graphSample: options?.graphSample,
    caveGraphs: options?.graphGenerators
      ? createCaveGraphEngine({
          generators: options.graphGenerators,
          contentFields,
          worldSeed: options.worldSeed,
          compile: (prepared, sample) => {
            const graph = prepared.__graph as { nodes: Node[]; edges: Edge[] } | undefined;
            const sub = graph
              ? createEvaluationContext(graph.nodes, graph.edges, undefined, {
                  contentFields,
                  worldSeed: options.worldSeed,
                  externalDensityExports: externalExportGraphs,
                  graphSample: sample,
                })
              : null;
            if (!sub) return () => 0;
            // Cache nodes memoize by position and are never read twice here.
            let calls = 0;
            return (x, y, z) => {
              if (++calls % 50_000 === 0) sub.clearMemo();
              return sub.evaluate(sub.rootId, x, y, z);
            };
          },
        })
      : undefined,
    evaluateVectorProvider,
    vec3Normalize,
    vec3Length,
    hashSeed,
  };

  function evaluateManualCurvePoints(rawPoints: unknown[] | undefined, inputVal: number): number {
    if (!rawPoints || rawPoints.length === 0) return inputVal;
    const fn = evalManual(normalizePoints(rawPoints));
    return fn ? fn(inputVal) : inputVal;
  }

  function evaluateCurveSpec(
    curveType: string,
    curveFields: Record<string, unknown>,
    inputVal: number,
  ): number {
    const normalizedType = curveType.replace(/^Curve:/, "");
    if (normalizedType === "Manual") {
      return evaluateManualCurvePoints(curveFields.Points as unknown[] | undefined, inputVal);
    }
    const curveFn = getCurveEvaluator(normalizedType, curveFields);
    return curveFn ? curveFn(inputVal) : inputVal;
  }

  function applyCurve(curveHandleName: string, inputVal: number, inputs: Map<string, string>): number {
    const curveNodeId = inputs.get(curveHandleName);
    if (!curveNodeId) return inputVal;
    const curveNode = nodeById.get(curveNodeId);
    if (!curveNode) return inputVal;
    const curveData = curveNode.data as Record<string, unknown>;
    const curveType = ((curveData.type as string) ?? "").replace(/^Curve:/, "");
    const curveFields = (curveData.fields as Record<string, unknown>) ?? {};
    return evaluateCurveSpec(curveType, curveFields, inputVal);
  }

  function applySpline(fields: Record<string, unknown>, inputVal: number): number {
    return evaluateManualCurvePoints(fields.Points as unknown[] | undefined, inputVal);
  }

  function mixHasSkippedInput(inputs: Map<string, string>): boolean {
    for (const source of inputs.values()) {
      if (isSkipped(nodeById.get(source))) return true;
    }
    return false;
  }

  function evaluate(nodeId: string, x: number, y: number, z: number): number {
    if (visiting.has(nodeId)) return 0; // cycle guard
    visiting.add(nodeId);

    const node = nodeById.get(nodeId);
    if (!node) {
      visiting.delete(nodeId);
      return 0;
    }

    const data = node.data as Record<string, unknown>;
    const type = getNodeType(node);
    const fields = (data.fields as Record<string, unknown>) ?? {};
    const inputs = inputEdges.get(nodeId) ?? new Map<string, string>();

    let result = 0;

    const handler = handlers.get(type);
    if (fields.Skip === true || (type === "Mix" && mixHasSkippedInput(inputs))) {
      result = 0; // the game builds a skipped density, and a Mix short of an input, as a constant 0
    } else if (handler) {
      result = handler(ctx, fields, inputs, x, y, z);
    } else if (UNSUPPORTED_TYPES.has(type)) {
      result = 0;
    } else {
      // Unknown type — try to follow Input handle
      const src = inputs.get("Input") ?? inputs.get("Inputs[0]");
      result = src ? evaluate(src, x, y, z) : 0;
    }

    visiting.delete(nodeId);
    return result;
  }

  function getInput(inputs: Map<string, string>, handle: string, x: number, y: number, z: number): number {
    const src = inputs.get(handle);
    if (!src) return 0;
    return evaluate(src, x, y, z);
  }

  return {
    rootId: root.id,
    evaluate,
    contentFields,
    clearMemo: () => {
      memoCache.clear();
      ctx.cellWallDist = Infinity;
    },
  };
}
