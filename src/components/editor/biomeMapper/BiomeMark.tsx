import type { CSSProperties } from "react";
import { BIOME_LABEL_HEIGHT, biomeLabelWidth } from "@/utils/biomeMapLabels";

/**
 * The mark that ties a biome together across the map, its key and the range
 * list. Neutral on purpose, so it reads on any biome tint.
 */
export function BiomeMark({
  text,
  className = "",
  style,
  ...rest
}: {
  text: string;
  className?: string;
  style?: CSSProperties;
  "aria-hidden"?: boolean;
  "data-biome-label"?: number;
}) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center whitespace-nowrap rounded border border-white/30 bg-tn-bg text-[11px] font-medium leading-none tabular-nums text-tn-text ${className}`}
      style={{ width: biomeLabelWidth(text), height: BIOME_LABEL_HEIGHT, ...style }}
      {...rest}
    >
      {text}
    </span>
  );
}
