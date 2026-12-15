import { useState } from "react";
import { X } from "lucide-react";
import { focusRing } from "@/components/ui/settingsPrimitives";
import { FieldTooltip } from "./FieldTooltip";

export interface PositionFilterRange {
  Min?: number;
  Max?: number;
  [key: string]: unknown;
}

interface PositionFilterRangesFieldProps {
  ranges: PositionFilterRange[];
  description?: string;
  /** Called while a number is typed. */
  onEdit: (next: PositionFilterRange[]) => void;
  /** Called when a range is added or removed. */
  onCommit: (next: PositionFilterRange[]) => void;
  onBlur: () => void;
}

interface RangeNumberProps {
  label: string;
  name: string;
  value: number;
  invalid: boolean;
  onChange: (value: number) => void;
  onBlur: () => void;
}

/** Number box that lets "-" and "" stand while typing, and only reports real numbers. */
function RangeNumber({ label, name, value, invalid, onChange, onBlur }: RangeNumberProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-tn-text-muted">
      {label}
      <input
        type="text"
        inputMode="decimal"
        aria-label={name}
        aria-invalid={invalid || undefined}
        value={draft ?? String(value)}
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          const next = Number(text);
          if (text.trim() !== "" && Number.isFinite(next)) onChange(next);
        }}
        onBlur={() => {
          setDraft(null);
          onBlur();
        }}
        className={`h-7 w-full min-w-0 rounded border bg-tn-bg px-2 text-right text-xs tabular-nums text-tn-text ${focusRing} ${
          invalid ? "border-red-400" : "border-tn-border"
        }`}
      />
    </label>
  );
}

/** The field ranges a position filter keeps: Min included, Max not. */
export function PositionFilterRangesField({
  ranges,
  description,
  onEdit,
  onCommit,
  onBlur,
}: PositionFilterRangesFieldProps) {
  const edit = (index: number, patch: PositionFilterRange) =>
    onEdit(ranges.map((range, i) => (i === index ? { ...range, ...patch } : range)));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[11px] text-tn-text-muted">
          Ranges kept
          {description && <FieldTooltip description={description} />}
        </span>
        <button
          type="button"
          onClick={() => {
            const start = ranges[ranges.length - 1]?.Max ?? 0;
            onCommit([...ranges, { Min: start, Max: start + 1 }]);
          }}
          className={`h-7 rounded px-2 text-[11px] text-tn-accent hover:bg-tn-accent/10 ${focusRing}`}
        >
          Add range
        </button>
      </div>

      {ranges.length === 0 && (
        <p className="text-[11px] text-tn-text-muted">No ranges, so every position is removed.</p>
      )}

      {ranges.map((range, index) => {
        const min = range.Min ?? 0;
        const max = range.Max ?? 0;
        const empty = min >= max;
        return (
          <div key={index} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <RangeNumber
                label="Min"
                name={`Range ${index + 1} minimum`}
                value={min}
                invalid={empty}
                onChange={(Min) => edit(index, { Min })}
                onBlur={onBlur}
              />
              <RangeNumber
                label="Max"
                name={`Range ${index + 1} maximum`}
                value={max}
                invalid={empty}
                onChange={(Max) => edit(index, { Max })}
                onBlur={onBlur}
              />
              <button
                type="button"
                aria-label={`Remove range ${index + 1}`}
                onClick={() => onCommit(ranges.filter((_, i) => i !== index))}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded text-tn-text-muted hover:bg-tn-border/40 hover:text-tn-text ${focusRing}`}
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
            {empty && (
              <p role="status" className="text-[11px] text-red-400">
                Keeps nothing: Min has to be below Max.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
