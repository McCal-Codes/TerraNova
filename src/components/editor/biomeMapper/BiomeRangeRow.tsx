import type { BiomeRangeEntry } from "@/stores/slices/types";
import type { ProjectBiomeEntry } from "@/utils/propSources/listProjectBiomes";
import { biomeColor } from "@/utils/biomeRangeColors";
import {
  clampMaxInput,
  clampMinInput,
  estimateCoveragePercent,
} from "@/utils/biomeRangeDomain";
import { BiomeNamePicker } from "./BiomeNamePicker";
import { BiomeMark } from "./BiomeMark";
import { BiomeRangeMiniBar } from "./BiomeRangeMiniBar";

export const BIOME_RANGE_ROW_H = 32;

/** Column sizes shared by the rows and their header, so both resize together. */
export const biomeRangeColumns = {
  row: "flex items-center gap-1.5 px-3",
  mark: "flex w-6 shrink-0 justify-center",
  swatch: "h-2.5 w-2.5 shrink-0",
  name: "min-w-0 flex-[2_1_7rem] max-w-64",
  bar: "min-w-0 flex-[3_1_5rem]",
  limit: "w-14 shrink-0",
  band: "w-10 shrink-0",
  remove: "w-6 shrink-0",
} as const;

export function BiomeRangeRow({
  range,
  index,
  isSelected,
  projectBiomes,
  compact = false,
  mark,
  isHighlighted = false,
  onHighlight,
  onSelect,
  onRename,
  onUpdateMin,
  onUpdateMax,
  onRemove,
  onOpenBiome,
  onDragMin,
  onDragMax,
  onDragMove,
  onCommitEdit,
}: {
  range: BiomeRangeEntry;
  index: number;
  isSelected: boolean;
  projectBiomes: ProjectBiomeEntry[];
  compact?: boolean;
  /** The number this biome carries on the selector map, when the map shows numbers or names. */
  mark?: string;
  isHighlighted?: boolean;
  onHighlight?: (on: boolean) => void;
  onSelect: () => void;
  onRename: (name: string) => void;
  onUpdateMin: (v: number) => void;
  onUpdateMax: (v: number) => void;
  onRemove: () => void;
  onOpenBiome: (path: string) => void;
  onDragMin: (e: React.PointerEvent) => void;
  onDragMax: (e: React.PointerEvent) => void;
  onDragMove: (e: React.PointerEvent) => void;
  onCommitEdit: () => void;
}) {
  const color = biomeColor(range.Biome);
  const coverage = estimateCoveragePercent(range);

  return (
    <div
      className={`${biomeRangeColumns.row} border-b border-white/[0.03] cursor-pointer transition-colors ${
        isSelected ? "bg-tn-accent/[0.08]" : isHighlighted ? "bg-white/5" : "hover:bg-white/5"
      }`}
      style={{ height: BIOME_RANGE_ROW_H }}
      onClick={onSelect}
      onPointerEnter={onHighlight && (() => onHighlight(true))}
      onPointerLeave={onHighlight && (() => onHighlight(false))}
    >
      {mark && <div className={biomeRangeColumns.mark}><BiomeMark text={mark} /></div>}
      <div className={`${biomeRangeColumns.swatch} rounded-[3px]`} style={{ backgroundColor: color }} />

      <div className={biomeRangeColumns.name}>
        <BiomeNamePicker
          rowIndex={index}
          value={range.Biome}
          projectBiomes={projectBiomes}
          onChange={onRename}
          onBlur={onCommitEdit}
          onOpenBiome={onOpenBiome}
        />
      </div>

      <div className={`${biomeRangeColumns.bar} h-4`}>
        <BiomeRangeMiniBar
          min={range.Min}
          max={range.Max}
          color={color}
          isSelected={isSelected}
          onDragMin={onDragMin}
          onDragMax={onDragMax}
          onDragMove={onDragMove}
        />
      </div>

      {!compact && (
        <>
          <input
            type="number"
            aria-label={`${range.Biome} minimum`}
            step={0.01}
            value={range.Min.toFixed(2)}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (!isNaN(v)) onUpdateMin(clampMinInput(v, range.Max));
            }}
            onBlur={onCommitEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-14 shrink-0 h-6 px-0.5 text-[11px] text-right bg-transparent border border-transparent hover:border-tn-border focus:border-tn-accent/50 rounded text-tn-text-muted focus:text-tn-text tabular-nums focus:outline-none"
          />

          <input
            type="number"
            aria-label={`${range.Biome} maximum`}
            step={0.01}
            value={range.Max.toFixed(2)}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (!isNaN(v)) onUpdateMax(clampMaxInput(v, range.Min));
            }}
            onBlur={onCommitEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-14 shrink-0 h-6 px-0.5 text-[11px] text-right bg-transparent border border-transparent hover:border-tn-border focus:border-tn-accent/50 rounded text-tn-text-muted focus:text-tn-text tabular-nums focus:outline-none"
          />

          <span
            className={`${biomeRangeColumns.band} text-right text-[11px] tabular-nums text-tn-text-muted`}
            title="Band width: this range's share of the selector axis. The map legend shows how much of the sampled map it covers."
          >
            <span className="sr-only">Band width </span>
            {coverage.toFixed(0)}%
          </span>
        </>
      )}

      <button
        type="button"
        aria-label={`Remove ${range.Biome || "biome"}`}
        className="w-6 shrink-0 h-6 flex items-center justify-center text-sm text-tn-text-muted/60 hover:text-red-400 transition-colors rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tn-accent"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        title="Remove"
      >
        ×
      </button>
    </div>
  );
}
