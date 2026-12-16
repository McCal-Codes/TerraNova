import type { EvalCtx, NodeHandler } from "../evalContext";

/**
 * The game's true/false density nodes (HytaleServer.jar, `hytalegenerator.density`).
 * A value counts as true when it is not exactly 0; results are 1 or 0.
 */

function inputAt(ctx: EvalCtx, inputs: Map<string, string>, index: number, x: number, y: number, z: number): number {
  const source = inputs.get(`Inputs[${index}]`);
  return source ? ctx.evaluate(source, x, y, z) : 0;
}

function countInputs(inputs: Map<string, string>): number {
  let count = 0;
  while (inputs.has(`Inputs[${count}]`)) count++;
  return count;
}

function comparison(test: (a: number, b: number) => boolean): NodeHandler {
  return (ctx, _fields, inputs, x, y, z) =>
    test(inputAt(ctx, inputs, 0, x, y, z), inputAt(ctx, inputs, 1, x, y, z)) ? 1 : 0;
}

/**
 * `Selector`: inputs are [then, else, condition]. `SelectorDensityAsset.build`
 * hands input 2 to the density as its condition, and anything but exactly
 * three inputs builds a constant 0.
 */
const handleSelector: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  if (countInputs(inputs) !== 3) return 0;
  return inputAt(ctx, inputs, 2, x, y, z) !== 0
    ? inputAt(ctx, inputs, 0, x, y, z)
    : inputAt(ctx, inputs, 1, x, y, z);
};

/** `Equal`: the two may differ by up to `Epsilon`. */
const handleEqual: NodeHandler = (ctx, fields, inputs, x, y, z) =>
  Math.abs(inputAt(ctx, inputs, 0, x, y, z) - inputAt(ctx, inputs, 1, x, y, z)) <= Number(fields.Epsilon ?? 0) ? 1 : 0;

/** `Comparator`: Double.compare(a, b), so -1, 0 or 1. */
const handleComparator: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const a = inputAt(ctx, inputs, 0, x, y, z);
  const b = inputAt(ctx, inputs, 1, x, y, z);
  return a < b ? -1 : a > b ? 1 : 0;
};

const handleAnd: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const count = countInputs(inputs);
  if (count === 0) return 0;
  for (let i = 0; i < count; i++) {
    if (inputAt(ctx, inputs, i, x, y, z) === 0) return 0;
  }
  return 1;
};

const handleOr: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const count = countInputs(inputs);
  for (let i = 0; i < count; i++) {
    if (inputAt(ctx, inputs, i, x, y, z) !== 0) return 1;
  }
  return 0;
};

const handleNor: NodeHandler = (ctx, fields, inputs, x, y, z) =>
  handleOr(ctx, fields, inputs, x, y, z) !== 0 ? 0 : 1;

const handleXor: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const count = countInputs(inputs);
  let truthy = 0;
  for (let i = 0; i < count; i++) {
    if (inputAt(ctx, inputs, i, x, y, z) !== 0) truthy++;
  }
  return truthy % 2 === 1 ? 1 : 0;
};

const handleNot: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const source = inputs.get("Inputs[0]") ?? inputs.get("Input");
  return (source ? ctx.evaluate(source, x, y, z) : 0) === 0 ? 1 : 0;
};

export function buildLogicHandlers(): Map<string, NodeHandler> {
  return new Map<string, NodeHandler>([
    ["Selector", handleSelector],
    ["Comparator", handleComparator],
    ["Equal", handleEqual],
    ["LessOrEqual", comparison((a, b) => a <= b)],
    ["LessThan", comparison((a, b) => a < b)],
    ["GreaterOrEqual", comparison((a, b) => a >= b)],
    ["GreaterThan", comparison((a, b) => a > b)],
    ["And", handleAnd],
    ["Or", handleOr],
    ["Nor", handleNor],
    ["Xor", handleXor],
    ["Not", handleNot],
  ]);
}
