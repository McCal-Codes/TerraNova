import { AssetCategory, CATEGORY_COLORS } from "@/schema/types";

export interface HandleDef {
  id: string;
  label: string;
  type: "source" | "target";
  category: AssetCategory;
  /** The game has its own default for this input, so leaving it open is not a problem. */
  optional?: boolean;
  /** The only node types that fit, when the category alone lets too many in. */
  onlyTypes?: readonly string[];
}

/** Whether a node of `sourceType` fits this input, beyond its category matching. */
export function acceptsNodeType(handle: HandleDef, sourceType: string): boolean {
  return !handle.onlyTypes || handle.onlyTypes.includes(sourceType);
}

export function optionalInput(handle: HandleDef): HandleDef {
  return { ...handle, optional: true };
}

/** Grey color used for all input (target) handles */
export const INPUT_HANDLE_COLOR = "#8C8878";

export function getHandleColor(category: AssetCategory): string {
  return CATEGORY_COLORS[category] ?? "#8C8878";
}

// Generic factory

export function categoryInput(id: string, label: string, category: AssetCategory): HandleDef {
  return { id, label, type: "target", category };
}

export function categoryOutput(id: string, label: string, category: AssetCategory): HandleDef {
  return { id, label, type: "source", category };
}

/**
 * A density that takes one input reads only the first, yet some of the game's own
 * files list more. The rest get a port of their own so they stay visible.
 */
export function unusedInput(handles: HandleDef[], handleId: string): HandleDef | undefined {
  const index = Number(/^Inputs\[(\d+)\]$/.exec(handleId)?.[1] ?? 0);
  return index > 0 && handles.some((handle) => handle.id === "Input" && handle.category === AssetCategory.Density)
    ? densityInput(handleId, `Unused ${index + 1}`)
    : undefined;
}

// Category-specific convenience functions

export function densityInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.Density };
}
export function densityOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.Density };
}

export function curveInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.Curve };
}
export function curveOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.Curve };
}

export function materialInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.MaterialProvider };
}
export function materialOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.MaterialProvider };
}

export function patternInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.Pattern };
}
export function patternOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.Pattern };
}

export function conditionInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.Condition };
}

export function positionInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.PositionProvider };
}
export function positionOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.PositionProvider };
}

export function scannerInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.Scanner };
}
export function scannerOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.Scanner };
}

export function assignmentInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.Assignment };
}
export function assignmentOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.Assignment };
}

export function vectorInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.VectorProvider };
}
/**
 * Takes the place of a plain X/Y/Z point that can also be typed on the node. The
 * game reads nothing but a point there, so only a constant vector fits.
 */
export function pointInput(id: string, label: string): HandleDef {
  return { ...optionalInput(vectorInput(id, label)), onlyTypes: ["Vector:Constant"] };
}
export function vectorOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.VectorProvider };
}

export function propInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.Prop };
}
export function propOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.Prop };
}

export function environmentInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.EnvironmentProvider };
}
export function environmentOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.EnvironmentProvider };
}

export function tintInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.TintProvider };
}
export function tintOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.TintProvider };
}

export function blockMaskInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.BlockMask };
}
export function blockMaskOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.BlockMask };
}

export function directionalityInput(id: string, label: string): HandleDef {
  return { id, label, type: "target", category: AssetCategory.Directionality };
}
export function directionalityOutput(id = "output", label = "Output"): HandleDef {
  return { id, label, type: "source", category: AssetCategory.Directionality };
}

// Shared density handle presets

export const DENSITY_INPUT_OUTPUT: HandleDef[] = [densityInput("Input", "Input"), densityOutput()];
export const DENSITY_OUTPUT_ONLY: HandleDef[] = [densityOutput()];
export const DENSITY_AB_INPUTS: HandleDef[] = [densityInput("Inputs[0]", "Input"), densityInput("Inputs[1]", "Input"), densityOutput()];
export const DENSITY_TWO_INPUTS: HandleDef[] = [densityInput("Inputs[0]", "Input 0"), densityInput("Inputs[1]", "Input 1"), densityOutput()];
