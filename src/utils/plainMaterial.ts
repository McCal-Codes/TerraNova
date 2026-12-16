/**
 * The block name of a material that is nothing more than its name, so the editor
 * can hold it as text. Undefined when it also has a fluid, is placed upside down
 * or is rotated: the name alone would lose those.
 */
export function plainMaterialName(material: unknown): string | undefined {
  if (typeof material === "string") return material;
  if (!material || typeof material !== "object" || Array.isArray(material) || "Type" in material) return undefined;
  const { Solid, Fluid, SolidBottomUp, SolidRotation } = material as Record<string, unknown>;
  return typeof Solid === "string" && !Fluid && !SolidBottomUp && !SolidRotation ? Solid : undefined;
}
