import type { EvalCtx, NodeHandler } from "../evalContext";
import { resolveCellularJitter } from "../scaleFields";
import { lastVoronoiCellCenter, lastVoronoiCellHash, lastVoronoiDistances } from "../voronoiNoise";
import { primeCellWallDistanceSideChannel } from "./terrainSpecific";
import {
  compilePositions, createNearestPositions, findNearestPositions,
  type PositionEnumerator,
} from "../gamePositions";

function syncVoronoiSideChannel(ctx: EvalCtx): void {
  ctx.cellWallDist = Math.max(0, (lastVoronoiDistances.d2 - lastVoronoiDistances.d1) / 2.0);
  ctx.cellHash = lastVoronoiCellHash;
  ctx.cellCenterX = lastVoronoiCellCenter.x;
  ctx.cellCenterY = lastVoronoiCellCenter.y;
  ctx.cellCenterZ = lastVoronoiCellCenter.z;
}

/* ── Exact path: positions laid out as the game does ───────────────── */

type Fields = Record<string, unknown>;

function nodeTypeAndFields(ctx: EvalCtx, nodeId: string | undefined): { type: string; fields: Fields } | null {
  const node = nodeId ? ctx.nodeById.get(nodeId) : undefined;
  if (!node) return null;
  const data = node.data as Record<string, unknown>;
  return {
    type: String(data.type ?? "").replace(/^Position:/, ""),
    fields: (data.fields as Fields) ?? {},
  };
}

/** Rebuilds the raw position asset a chain of position nodes was imported from. */
function positionNodesToSpec(ctx: EvalCtx, nodeId: string, depth = 0): unknown {
  const node = nodeTypeAndFields(ctx, nodeId);
  if (!node || depth > 16) return null;
  const inputs = ctx.inputEdges.get(nodeId);
  const spec: Fields = { ...node.fields, Type: node.type };
  // A vector field can arrive as a connected constant instead of a plain value.
  for (const key of ["Scale", "Offset"]) {
    const source = inputs?.get(key);
    const value = source ? nodeTypeAndFields(ctx, source)?.fields.Value : undefined;
    if (spec[key] === undefined && value !== undefined) spec[key] = value;
  }
  const child = inputs?.get("Positions");
  if (child) spec.Positions = positionNodesToSpec(ctx, child, depth + 1);
  return spec;
}

function positionEnumeratorFor(ctx: EvalCtx, sourceId: string): PositionEnumerator | null {
  if (!ctx.positionEnumerators.has(sourceId)) {
    ctx.positionEnumerators.set(
      sourceId,
      compilePositions(positionNodesToSpec(ctx, sourceId), ctx.frameworkPositions, ctx.hashSeed),
    );
  }
  return ctx.positionEnumerators.get(sourceId) ?? null;
}

const nearest = createNearestPositions();

/**
 * `PositionsDensity` with the game's own cell positions and return types.
 * Returns null when the positions or the return type are not reproduced here,
 * and the caller falls back to the Voronoi approximation.
 */
function evaluateGamePositions(
  ctx: EvalCtx, fields: Fields, inputs: Map<string, string>, x: number, y: number, z: number,
): number | null {
  const positionsId = inputs.get("Positions");
  if (!positionsId) return null;

  // An import from the game keeps these as text fields; a hand-built graph has them as nodes.
  const returnNodeId = inputs.get("ReturnType");
  const returnNode = nodeTypeAndFields(ctx, returnNodeId);
  const returnType = typeof fields.ReturnType === "string" ? fields.ReturnType : returnNode?.type ?? "Distance";
  if (returnType === "Density" || returnType === "Imported") return null;

  const enumerate = positionEnumeratorFor(ctx, positionsId);
  if (!enumerate) return null;

  const distanceType = typeof fields.DistanceFunction === "string"
    ? fields.DistanceFunction
    : nodeTypeAndFields(ctx, inputs.get("DistanceFunction"))?.type ?? "Euclidean";
  const maxDistance = Number(fields.MaxDistance ?? 0);

  const found = findNearestPositions(enumerate, x, y, z, maxDistance, distanceType === "Manhattan", nearest);
  const { d1, d2, has1, x1, y1, z1 } = found;
  ctx.cellWallDist = found.has2 ? Math.max(0, (d2 - d1) / 2) : Infinity;
  ctx.cellCenterX = x1;
  ctx.cellCenterY = y1;
  ctx.cellCenterZ = z1;

  const returnInputs = returnNodeId ? ctx.inputEdges.get(returnNodeId) : undefined;
  if (returnType === "CellValue") {
    const densityId = inputs.get("ReturnDensity") ?? returnInputs?.get("Density");
    if (!has1 || !densityId) {
      return Number(fields.ReturnDefaultValue ?? returnNode?.fields.DefaultValue ?? 0);
    }
    // Every sample in a cell reads the density at the cell's own position.
    return ctx.evaluate(densityId, x1, y1, z1);
  }
  if (returnType === "Curve") {
    return returnInputs?.has("Curve")
      ? ctx.applyCurve("Curve", d1, returnInputs)
      : ctx.applyCurve("ReturnCurve", d1, inputs);
  }

  if (maxDistance <= 0) return 0;
  if (!has1) return returnType === "Distance2Sub" ? -1 : 1;
  switch (returnType) {
    case "Distance": return (d1 / maxDistance) * 2 - 1;
    case "Distance2": return (d2 / maxDistance) * 2 - 1;
    case "Distance2Add": return (d1 + d2) / maxDistance - 1;
    case "Distance2Sub": return ((d2 - d1) / maxDistance) * 2 - 1;
    case "Distance2Mul": return (d2 / maxDistance) * (d1 / maxDistance) * 2 - 1;
    case "Distance2Div": return (d1 / maxDistance / (d2 / maxDistance)) * 2 - 1;
    default: return null;
  }
}

/* ── Approximation: built-in Voronoi cells ─────────────────────────── */

const handlePositionsCellNoise: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const exact = evaluateGamePositions(ctx, fields, inputs, x, y, z);
  if (exact !== null) return exact;
  const scale = Number(fields.Scale ?? 1.0);
  const seed = ctx.hashSeed(fields.Seed as string | number | undefined);
  const returnType = (fields.ReturnType as string) ?? "Distance";
  const distFn = (fields.DistanceFunction as string) ?? "Euclidean";
  // V2 CellNoiseField doubles jitter: jitter *= 2.0
  const jitter = resolveCellularJitter(fields.Jitter, 0.5) * 2.0;
  const noise = ctx.getVoronoi2D(seed, returnType, jitter, returnType, distFn);
  const sx = scale !== 0 ? x / scale : x;
  const sz = scale !== 0 ? z / scale : z;
  let raw = noise(sx, sz);
  syncVoronoiSideChannel(ctx);
  // ReturnType delegation (matching VoronoiNoise2D/3D handlers)
  if (returnType === "Curve") {
    raw = ctx.applyCurve("ReturnCurve", raw, inputs);
  } else if (returnType === "Density") {
    raw = ctx.getInput(inputs, "ReturnDensity", x, y, z) * raw;
  }
  return raw;
};

const handleCellWallDistance: NodeHandler = (ctx, _fields, _inputs, x, y, z) => {
  if (ctx.cellWallDist < Infinity) {
    return ctx.cellWallDist;
  }
  primeCellWallDistanceSideChannel(ctx, x, y, z);
  if (ctx.cellWallDist < Infinity) {
    return ctx.cellWallDist;
  }
  return 0;
};

const handlePositions3D: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const scale = Number(fields.Scale ?? 1.0);
  const seed = ctx.hashSeed(fields.Seed as string | number | undefined);
  const returnType = (fields.ReturnType as string) ?? "Distance";
  const distFn = (fields.DistanceFunction as string) ?? "Euclidean";
  const jitter = resolveCellularJitter(fields.Jitter, 0.5) * 2.0;
  const noise = ctx.getVoronoi3D(seed, returnType, jitter, returnType, distFn);
  const sx = scale !== 0 ? x / scale : x;
  const sy = scale !== 0 ? y / scale : y;
  const sz = scale !== 0 ? z / scale : z;
  let raw = noise(sx, sy, sz);
  syncVoronoiSideChannel(ctx);
  // ReturnType delegation (matching VoronoiNoise2D/3D handlers)
  if (returnType === "Curve") {
    raw = ctx.applyCurve("ReturnCurve", raw, inputs);
  } else if (returnType === "Density") {
    raw = ctx.getInput(inputs, "ReturnDensity", x, y, z) * raw;
  }
  return raw;
};

export function buildCellNoiseHandlers(): Map<string, NodeHandler> {
  return new Map<string, NodeHandler>([
    ["PositionsCellNoise", handlePositionsCellNoise],
    ["CellWallDistance", handleCellWallDistance],
    ["Positions3D", handlePositions3D],
  ]);
}
