/** Below this the ranges and the map are each too narrow side by side, so they stack. */
export const BIOME_MAPPER_TWO_COLUMN_WIDTH = 880;

/** How the Biome Placement page uses the width its panel has (not the window's). */
export function biomeMapperLayout(panelWidth: number, advanced: boolean): { twoColumns: boolean } {
  return { twoColumns: advanced && panelWidth >= BIOME_MAPPER_TWO_COLUMN_WIDTH };
}
