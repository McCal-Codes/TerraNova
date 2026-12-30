import type { NodeHandler } from "../evalContext";

const handleConstant: NodeHandler = (_ctx, fields) => {
  return Number(fields.Value ?? 0);
};

const handleZero: NodeHandler = () => 0;

const handleOne: NodeHandler = () => 1;

const handleCache: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  // Use source node ID as proxy for the original nodeId-based cache key.
  // The original used `${nodeId}:${x}:${y}:${z}` — we use the Input source ID
  // which is unique per Cache node (each has a different input connection).
  const src = inputs.get("Input");
  if (!src) return 0;
  const cacheKey = `${src}:co:${x}:${y}:${z}`;
  const cached = ctx.memoCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const result = ctx.getInput(inputs, "Input", x, y, z);
  ctx.memoCache.set(cacheKey, result);
  return result;
};

const handleFlatCache: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  return ctx.getInput(inputs, "Input", x, y, z);
};

const handleWrap: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  return ctx.getInput(inputs, "Input", x, y, z);
};

const handlePassthrough: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  return ctx.getInput(inputs, "Input", x, y, z);
};

const handleDebug: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  return ctx.getInput(inputs, "Input", x, y, z);
};

const handleCurveMapper: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const inputVal = ctx.getInput(inputs, "Input", x, y, z);
  if (inputs.has("Curve")) {
    return ctx.applyCurve("Curve", inputVal, inputs);
  }
  const inline = fields.Curve;
  if (inline && typeof inline === "object" && !Array.isArray(inline)) {
    const spec = inline as Record<string, unknown>;
    const curveType = String(spec.Type ?? "Manual");
    return ctx.evaluateCurveSpec(curveType, spec, inputVal);
  }
  return inputVal;
};

const handleSplineFunction: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const inputVal = ctx.getInput(inputs, "Input", x, y, z);
  return ctx.applySpline(fields, inputVal);
};

/**
 * Graph: density carved by a graph generator asset (shipped biomes use it for
 * cave networks, arches and roots). The graph itself is not evaluated here, so
 * the node reads its BackgroundValue everywhere: the value the game returns
 * away from the graph's content. Without this the node read 0 and, inside a
 * Min, removed the terrain above it.
 */
const handleGraph: NodeHandler = (ctx, fields, _inputs, x, y, z) => {
  const carved = ctx.caveGraphs?.sample(fields, x, y, z);
  if (carved !== null && carved !== undefined) return carved;
  const value = Number(fields.BackgroundValue ?? 0);
  return Number.isFinite(value) ? value : 0;
};

/** Distance to the nearest graph edge; only meaningful inside a graph content density. */
const handleDistanceToGraphEdge: NodeHandler = (ctx) => ctx.graphSample?.edgeDistance ?? 0;

export function buildSimpleHandlers(): Map<string, NodeHandler> {
  return new Map<string, NodeHandler>([
    ["Constant", handleConstant],
    ["Zero", handleZero],
    ["One", handleOne],
    ["Cache", handleCache],
    ["CacheOnce", handleCache],
    ["FlatCache", handleFlatCache],
    ["Cache2D", handleFlatCache],
    ["Wrap", handleWrap],
    ["Passthrough", handlePassthrough],
    ["Debug", handleDebug],
    ["Graph", handleGraph],
    ["DistanceToGraphEdge", handleDistanceToGraphEdge],
    ["CurveMapper", handleCurveMapper],
    ["CurveFunction", handleCurveMapper],
    ["SplineFunction", handleSplineFunction],
  ]);
}
