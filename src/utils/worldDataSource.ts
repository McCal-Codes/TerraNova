/** Where the World preview's terrain came from. One definition for the controls and the viewport badge. */
export type WorldDataSource = "save" | "mixed" | "synthetic";

export interface WorldDataSourceInfo {
  /** Short text for the badge beside the legend. */
  short: string;
  /** Full sentence fragment for the controls, after "Terrain:". */
  detail: string;
  /** True when every chunk shown was read from the save. */
  fromSave: boolean;
}

const INFO: Record<WorldDataSource, WorldDataSourceInfo> = {
  save: { short: "Saved chunks", detail: "saved chunks from disk", fromSave: true },
  mixed: { short: "Saved + synthetic", detail: "mix of saved + synthetic chunks", fromSave: false },
  synthetic: { short: "Synthetic", detail: "synthetic fallback (not on disk yet)", fromSave: false },
};

export function describeWorldDataSource(source: WorldDataSource | null | undefined): WorldDataSourceInfo | null {
  return source ? INFO[source] : null;
}
