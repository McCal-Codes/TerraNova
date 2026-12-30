import type { CSSProperties } from "react";
import {
  LAYOUT_PICKER_CLEAR_BOTTOM_VAR,
  LAYOUT_PICKER_CLEAR_TOP_VAR,
} from "@/utils/layoutPickerPosition";

/**
 * Padding that keeps a view's content clear of the floating layout picker.
 * The workspace publishes the measured values; outside a workspace they are 0.
 */
export const layoutPickerClearStyle: CSSProperties = {
  paddingTop: `var(${LAYOUT_PICKER_CLEAR_TOP_VAR}, 0px)`,
  paddingBottom: `var(${LAYOUT_PICKER_CLEAR_BOTTOM_VAR}, 0px)`,
};
