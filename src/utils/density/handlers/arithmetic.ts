import type { NodeHandler } from "../evalContext";

const handleInverter: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  return -ctx.getInput(inputs, "Input", x, y, z);
};

const handleAbs: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  return Math.abs(ctx.getInput(inputs, "Input", x, y, z));
};

const handleSqrt: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  return Math.sqrt(Math.abs(ctx.getInput(inputs, "Input", x, y, z)));
};

const handleCubeRoot: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  return Math.cbrt(ctx.getInput(inputs, "Input", x, y, z));
};

const handleSquare: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const v = ctx.getInput(inputs, "Input", x, y, z);
  return v * v;
};

const handleCubeMath: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const v = ctx.getInput(inputs, "Input", x, y, z);
  return v * v * v;
};

const handleInverse: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const v = ctx.getInput(inputs, "Input", x, y, z);
  return v === 0 ? 0 : 1 / v;
};

const handleSumSelf: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const count = Math.max(1, Number(fields.Count ?? 2));
  return ctx.getInput(inputs, "Input", x, y, z) * count;
};

const handleModulo: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const v = ctx.getInput(inputs, "Input", x, y, z);
  const divisor = Number(fields.Divisor ?? 1.0);
  return divisor === 0 ? 0 : v % divisor;
};

const handleOffsetConstant: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const v = ctx.getInput(inputs, "Input", x, y, z);
  const offset = Number(fields.Offset ?? fields.Value ?? 0);
  return v + offset;
};

const handlePow: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const v = ctx.getInput(inputs, "Input", x, y, z);
  const exp = Number(fields.Exponent ?? 2);
  return Math.pow(Math.abs(v), exp) * Math.sign(v);
};

const handleSum: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  let sum = 0;
  for (let i = 0; inputs.has(`Inputs[${i}]`); i++) {
    sum += ctx.getInput(inputs, `Inputs[${i}]`, x, y, z);
  }
  return sum;
};

const clampTo = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));

const TRIG_FUNCTIONS: Record<string, (value: number) => number> = {
  Sin: Math.sin,
  Cos: Math.cos,
  Tan: (value) => clampTo(Math.tan(value), 1_000_000),
  Asin: (value) => Math.asin(clampTo(value, 1)),
  Acos: (value) => Math.acos(clampTo(value, 1)),
  Atan: Math.atan,
};

/** The game's `TrigDensity`: in radians, after `InputScale`, and 0 for anything not finite. */
const handleTrig: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const source = inputs.get("Input");
  if (!source) return 0;
  const apply = TRIG_FUNCTIONS[String(fields.Function ?? "Sin")] ?? Math.sin;
  const result = apply(ctx.evaluate(source, x, y, z) * Number(fields.InputScale ?? 1));
  return Number.isFinite(result) ? result : 0;
};

const handleWeightedSum: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const weights = (fields.Weights as number[]) ?? [];
  let wsum = 0;
  for (let i = 0; inputs.has(`Inputs[${i}]`); i++) {
    wsum += ctx.getInput(inputs, `Inputs[${i}]`, x, y, z) * (weights[i] ?? 1);
  }
  return wsum;
};

const handleMultiplier: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  let prod = 1;
  for (let i = 0; inputs.has(`Inputs[${i}]`); i++) {
    prod *= ctx.getInput(inputs, `Inputs[${i}]`, x, y, z);
  }
  if (inputs.has("InputA") || inputs.has("InputB")) {
    return ctx.getInput(inputs, "InputA", x, y, z) * ctx.getInput(inputs, "InputB", x, y, z);
  }
  return inputs.has("Inputs[0]") ? prod : 0; // MultiplierDensity: no inputs is 0
};

export function buildArithmeticHandlers(): Map<string, NodeHandler> {
  return new Map<string, NodeHandler>([
    ["Inverter", handleInverter],
    ["Negate", handleInverter],
    ["Abs", handleAbs],
    ["Sqrt", handleSqrt],
    ["SquareRoot", handleSqrt],
    ["CubeRoot", handleCubeRoot],
    ["Square", handleSquare],
    ["CubeMath", handleCubeMath],
    ["Inverse", handleInverse],
    ["SumSelf", handleSumSelf],
    ["Modulo", handleModulo],
    ["OffsetConstant", handleOffsetConstant],
    ["Pow", handlePow],
    ["Sum", handleSum],
    ["WeightedSum", handleWeightedSum],
    ["Trig", handleTrig],
    ["Multiplier", handleMultiplier],
    ["Product", handleMultiplier],
  ]);
}
