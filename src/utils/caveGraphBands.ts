import type { Edge, Node } from "@xyflow/react";
import {
  getCurveMapperManualPoints,
  isBaseHeightDistanceInput,
  resolveCurveMapperInputNode,
  type ManualCurvePoint,
} from "@/utils/curveMapperDiagnostics";
import { getNodeType } from "@/utils/density/evalTypes";

/**
 * Where a biome's graph-generated caves can occur.
 *
 * The game's biomes limit a `Graph` density node (a cave network built by a
 * graph generator asset) to a depth band:
 *
 *   Mix(Constant, Graph, CurveMapper(BaseHeight distance))
 *
 * The curve is the weight of the cave graph by height relative to a base
 * height, so the band can be read from the biome itself. The preview does not
 * evaluate the graph's tunnels (see the `Graph` handler), so this is what it
 * can say honestly: the heights where the game may carve caves.
 */
export interface CaveGraphBand {
  /** The Graph node. */
  nodeId: string;
  /** Graph generator asset the node imports, when it names one. */
  generator: string | null;
  /** World Y range where the cave graph has any weight. Null when no band limits it. */
  minY: number | null;
  maxY: number | null;
  /** World Y range where the cave graph has full weight. Null when it never does. */
  fullMinY: number | null;
  fullMaxY: number | null;
  /** Name of the base height the band is measured from, when there is one. */
  baseHeightName: string | null;
}

function fieldsOf(node: Node): Record<string, unknown> {
  return ((node.data as Record<string, unknown>)?.fields as Record<string, unknown>) ?? {};
}

function generatorName(fields: Record<string, unknown>): string | null {
  const generator = fields.GraphGenerator;
  if (!generator || typeof generator !== "object") return null;
  const rec = generator as Record<string, unknown>;
  for (const key of ["ImportName", "ExportName"]) {
    const value = rec[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/**
 * Smallest and largest curve input where the weight passes `isIn`. With
 * `reachNeighbours`, the range extends to the neighbouring points that fail
 * it, because the weight is already above zero on the way there.
 */
function rangeWhere(
  points: ManualCurvePoint[],
  isIn: (point: ManualCurvePoint) => boolean,
  reachNeighbours: boolean,
): [number, number] | null {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const point = points[i]!;
    if (!isIn(point)) continue;
    const before = points[i - 1];
    const after = points[i + 1];
    min = Math.min(min, reachNeighbours && before && !isIn(before) ? before.inVal : point.inVal);
    max = Math.max(max, reachNeighbours && after && !isIn(after) ? after.inVal : point.inVal);
  }
  return Number.isFinite(min) ? [min, max] : null;
}

export function detectCaveGraphBands(
  nodes: Node[],
  edges: Edge[],
  contentFields: Record<string, number>,
): CaveGraphBand[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const inputsOf = (id: string) => edges.filter((edge) => edge.target === id);
  const bands: CaveGraphBand[] = [];

  for (const node of nodes) {
    if (getNodeType(node) !== "Graph") continue;
    const band: CaveGraphBand = {
      nodeId: node.id,
      generator: generatorName(fieldsOf(node)),
      minY: null,
      maxY: null,
      fullMinY: null,
      fullMaxY: null,
      baseHeightName: null,
    };

    for (const out of edges.filter((edge) => edge.source === node.id)) {
      const mix = byId.get(out.target);
      if (!mix || getNodeType(mix) !== "Mix") continue;
      const factorEdge = inputsOf(mix.id).find((edge) => edge.targetHandle === "Factor");
      const curveMapper = factorEdge ? byId.get(factorEdge.source) : undefined;
      if (!curveMapper || getNodeType(curveMapper) !== "CurveMapper") continue;
      const points = getCurveMapperManualPoints(curveMapper, nodes, edges);
      const heightNode = resolveCurveMapperInputNode(curveMapper.id, nodes, edges);
      // The curve must read a height relative to a base height, and the base
      // must be known, or the band cannot be placed.
      if (points.length === 0 || !heightNode || !isBaseHeightDistanceInput(heightNode)) continue;
      const heightFields = fieldsOf(heightNode);
      const baseName = typeof heightFields.BaseHeightName === "string" ? heightFields.BaseHeightName : "Base";
      const base = contentFields[baseName];
      if (typeof base !== "number") continue;

      // Mix(A, B, f) = A + (B - A) * f: the factor is B's weight.
      const graphIsB = out.targetHandle === "InputB";
      const weightOf = (point: ManualCurvePoint) => (graphIsB ? point.outVal : 1 - point.outVal);
      const any = rangeWhere(points, (point) => weightOf(point) > 0, true);
      const full = rangeWhere(points, (point) => weightOf(point) >= 1 - 1e-9, false);
      if (!any) continue;
      band.baseHeightName = baseName;
      band.minY = base + any[0];
      band.maxY = base + any[1];
      band.fullMinY = full ? base + full[0] : null;
      band.fullMaxY = full ? base + full[1] : null;
      break;
    }
    bands.push(band);
  }
  return bands;
}
