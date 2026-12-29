import type { NodeHandler } from "../evalContext";

const handleConditional: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const cond = ctx.getInput(inputs, "Condition", x, y, z);
  const threshold = Number(fields.Threshold ?? 0);
  return cond >= threshold
    ? ctx.getInput(inputs, "TrueInput", x, y, z)
    : ctx.getInput(inputs, "FalseInput", x, y, z);
};

const handleMin: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  let result = ctx.getInput(inputs, "Inputs[0]", x, y, z);
  for (let i = 1; inputs.has(`Inputs[${i}]`); i++) {
    result = Math.min(result, ctx.getInput(inputs, `Inputs[${i}]`, x, y, z));
  }
  return result;
};

const handleMax: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  let result = ctx.getInput(inputs, "Inputs[0]", x, y, z);
  for (let i = 1; inputs.has(`Inputs[${i}]`); i++) {
    result = Math.max(result, ctx.getInput(inputs, `Inputs[${i}]`, x, y, z));
  }
  return result;
};

const handleAverageFunction: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  let avgSum = 0;
  let avgCount = 0;
  for (let i = 0; inputs.has(`Inputs[${i}]`); i++) {
    avgSum += ctx.getInput(inputs, `Inputs[${i}]`, x, y, z);
    avgCount++;
  }
  return avgCount > 0 ? avgSum / avgCount : 0;
};

const handleMix: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const a = ctx.getInput(inputs, "InputA", x, y, z);
  const b = ctx.getInput(inputs, "InputB", x, y, z);
  const hasFactor = inputs.has("Factor");
  const f = hasFactor ? ctx.getInput(inputs, "Factor", x, y, z) : 0.5;
  return a + (b - a) * f;
};

/**
 * `SelfMix` (0.9) blends `Other` with `Gauge`, and `Gauge` sets its own share.
 * From `SelfMixDensity.evaluate`: ratio = RatioCurve(gauge); ratio >= 1 returns
 * gauge without reading Other, ratio <= 0 returns other, and between the two it
 * is other * (1 - ratio) + gauge * ratio.
 */
const handleSelfMix: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const gauge = ctx.getInput(inputs, "Gauge", x, y, z);
  const ratio = ctx.applyCurve("RatioCurve", gauge, inputs);
  if (ratio >= 1) return gauge;
  const other = ctx.getInput(inputs, "Other", x, y, z);
  if (ratio <= 0) return other;
  return other * (1 - ratio) + gauge * ratio;
};

/**
 * Switch — pick the input whose case matches the ambient switch state.
 *
 * V2's field is `SwitchCases` (plus an optional `Default`); `SwitchStates` is a
 * TerraNova-era spelling kept for graphs already saved with it.
 *
 * The comparison is a plain integer equality against `Context.switchState`, which
 * SwitchStateDensity assigns directly as an `int`. It previously ran both sides
 * through `hashSeed`, which only behaved because the old seed helper passed numbers
 * through unchanged — it is a seed derivation, not an integer parser.
 */
const handleSwitch: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const switchCases = (fields.SwitchCases ?? fields.SwitchStates) as (string | number)[] | undefined;
  if (switchCases && switchCases.length > 0) {
    for (let i = 0; i < switchCases.length; i++) {
      if (Math.trunc(Number(switchCases[i] ?? 0)) === ctx.switchState) {
        const src = inputs.get(`Inputs[${i}]`);
        return src ? ctx.evaluate(src, x, y, z) : 0;
      }
    }
    const fallback = inputs.get("Default");
    return fallback ? ctx.evaluate(fallback, x, y, z) : 0;
  } else {
    const selector = Math.max(0, Math.floor(Number(fields.Selector ?? 0)));
    const src = inputs.get(`Inputs[${selector}]`);
    return src ? ctx.evaluate(src, x, y, z) : 0;
  }
};

const handleBlendCurve: NodeHandler = (ctx, _fields, inputs, x, y, z) => {
  const a = ctx.getInput(inputs, "InputA", x, y, z);
  const b = ctx.getInput(inputs, "InputB", x, y, z);
  const rawFactor = ctx.getInput(inputs, "Factor", x, y, z);
  const curvedFactor = ctx.applyCurve("Curve", rawFactor, inputs);
  return a + (b - a) * curvedFactor;
};

interface MultiMixKeyedEntry {
  Value: number;
  DensityIndex: number;
}

/**
 * `MultiMix` — interpolate between N keyed densities by a selector density.
 *
 * The node carries two key shapes and both are live:
 *
 *  - **New node**: `Keys` is a flat number[], one per `Densities[i]`.
 *  - **Opened file**: `Keys` is [{Value, DensityIndex}].
 *
 * Both have the densities on `Densities[i]` and the selector on `Selector`. A graph
 * from before that has everything on `Inputs[i]`, as the file does, and there the
 * last input is the selector: `MultiMixDensityAsset.build` takes `getLast()`. It
 * gives a key that points past the densities none, and drops such keys at the ends.
 *
 * A third, unrelated shape exists: TerraNova's BlendCurve exports as a 3-input
 * MultiMix with a Curve and no Keys. That is handled by the importer's named
 * handles, never here.
 */
const handleMultiMix: NodeHandler = (ctx, fields, inputs, x, y, z) => {
  const rawKeys = fields.Keys;
  if (!Array.isArray(rawKeys) || rawKeys.length === 0) return 0;

  let inputCount = 0;
  while (inputs.has(`Inputs[${inputCount}]`)) inputCount++;
  const selector = ctx.getInput(inputs, inputCount > 0 ? `Inputs[${inputCount - 1}]` : "Selector", x, y, z);
  const handleOf = (index: number): string =>
    inputCount === 0 ? `Densities[${index}]` : index < inputCount - 1 ? `Inputs[${index}]` : "";

  const entries = (rawKeys as (number | MultiMixKeyedEntry)[]).map((key, index) =>
    typeof key === "number"
      ? { value: key, handle: handleOf(index) }
      : { value: Number(key.Value ?? 0), handle: handleOf(Number(key.DensityIndex ?? 0)) });

  const at = (handle: string): number => ctx.getInput(inputs, handle, x, y, z);

  // Sort by key value so bracketing works regardless of authoring order.
  const sorted = [...entries].sort((a, b) => a.value - b.value);
  while (sorted.length > 0 && !inputs.has(sorted[0].handle)) sorted.shift();
  while (sorted.length > 0 && !inputs.has(sorted[sorted.length - 1].handle)) sorted.pop();
  if (sorted.length === 0) return 0;
  if (selector <= sorted[0].value) return at(sorted[0].handle);
  const last = sorted[sorted.length - 1];
  if (selector >= last.value) return at(last.handle);

  for (let i = 0; i < sorted.length - 1; i++) {
    const lo = sorted[i];
    const hi = sorted[i + 1];
    if (selector < lo.value || selector > hi.value) continue;
    const span = hi.value - lo.value;
    // Coincident keys would divide by zero; take the lower deterministically.
    if (span === 0) return at(lo.handle);
    const t = (selector - lo.value) / span;
    const a = at(lo.handle);
    const b = at(hi.handle);
    return a + (b - a) * t;
  }
  return at(sorted[0].handle);
};

export function buildCombinatorHandlers(): Map<string, NodeHandler> {
  return new Map<string, NodeHandler>([
    ["Conditional", handleConditional],
    ["Min", handleMin],
    ["MinFunction", handleMin],
    ["Max", handleMax],
    ["MaxFunction", handleMax],
    ["AverageFunction", handleAverageFunction],
    ["Mix", handleMix],
    ["Blend", handleMix],
    ["Switch", handleSwitch],
    ["MultiMix", handleMultiMix],
    ["SelfMix", handleSelfMix],
    ["BlendCurve", handleBlendCurve],
  ]);
}
