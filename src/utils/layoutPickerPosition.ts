export const LAYOUT_PICKER_POSITION_KEY = "terranova-layout-picker-position";
import { safeStoredJson } from "@/utils/safeLocalStorage";

export interface LayoutPickerPosition {
  x: number;
  y: number;
}

export interface StoredLayoutPickerPosition extends LayoutPickerPosition {
  custom: boolean;
}

const MARGIN = 12;

/** CSS variables the workspace publishes so views can keep clear of the picker. */
export const LAYOUT_PICKER_CLEAR_TOP_VAR = "--tn-layout-picker-clear-top";
export const LAYOUT_PICKER_CLEAR_BOTTOM_VAR = "--tn-layout-picker-clear-bottom";

export interface LayoutPickerClearance {
  top: number;
  bottom: number;
}

/**
 * Room a view should leave free so the picker never covers its content.
 *
 * The picker reserves a band only while it rests against the top or bottom
 * edge (its default, and where a drag is clamped to). Floated anywhere else it
 * is the user's choice to cover that spot, and reserving a band there would
 * only waste space. Derived from the measured picker, never a fixed height.
 */
export function layoutPickerClearance(
  position: LayoutPickerPosition | null,
  containerHeight: number,
  pickerHeight: number,
): LayoutPickerClearance {
  if (!position || pickerHeight <= 0 || containerHeight <= 0) return { top: 0, bottom: 0 };
  const band = pickerHeight + MARGIN * 2;
  // Too short to give up a band: let the picker float over the content.
  if (band * 2 > containerHeight) return { top: 0, bottom: 0 };
  const atBottom = position.y + pickerHeight + MARGIN >= containerHeight - 1;
  const atTop = position.y <= MARGIN + 1;
  return { top: !atBottom && atTop ? band : 0, bottom: atBottom ? band : 0 };
}

/** Default: bottom-center — clears status HUD (top-left), preview chrome (top), minimap (bottom-left), RF controls (bottom-right). */
export function defaultLayoutPickerPosition(
  containerWidth: number,
  containerHeight: number,
  pickerWidth: number,
  pickerHeight: number,
): LayoutPickerPosition {
  return {
    x: Math.max(MARGIN, (containerWidth - pickerWidth) / 2),
    y: Math.max(MARGIN, containerHeight - pickerHeight - MARGIN),
  };
}

export function clampLayoutPickerPosition(
  x: number,
  y: number,
  containerWidth: number,
  containerHeight: number,
  pickerWidth: number,
  pickerHeight: number,
): LayoutPickerPosition {
  const maxX = Math.max(MARGIN, containerWidth - pickerWidth - MARGIN);
  const maxY = Math.max(MARGIN, containerHeight - pickerHeight - MARGIN);
  return {
    x: Math.min(Math.max(MARGIN, x), maxX),
    y: Math.min(Math.max(MARGIN, y), maxY),
  };
}

export function loadLayoutPickerPosition(): StoredLayoutPickerPosition | null {
  const parsed = safeStoredJson<StoredLayoutPickerPosition | null>(LAYOUT_PICKER_POSITION_KEY, null);
  if (
    parsed
    && typeof parsed.x === "number"
    && typeof parsed.y === "number"
    && typeof parsed.custom === "boolean"
  ) {
    return parsed;
  }
  return null;
}

export function saveLayoutPickerPosition(position: StoredLayoutPickerPosition): void {
  try {
    localStorage.setItem(LAYOUT_PICKER_POSITION_KEY, JSON.stringify(position));
  } catch {
    // ignore quota errors
  }
}
