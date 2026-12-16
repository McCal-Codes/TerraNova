import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Tags } from "lucide-react";
import {
  PreviewCheckbox, PreviewControlGroup, previewButtonClass, previewCheckboxLabelClass,
} from "@/components/preview/controls/PreviewControlPrimitives";
import { previewHudPanelClass } from "@/components/ui/surfaceStyles";
import { useUIStore } from "@/stores/uiStore";
import type { BiomeMapLabelMode } from "@/utils/biomeMapLabels";

const LABEL_OPTIONS: { value: BiomeMapLabelMode; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "numbers", label: "Numbers" },
  { value: "names", label: "Names" },
];

/** One button for everything that identifies biomes on the selector map. */
export function BiomeMapLabelMenu() {
  const labels = useUIStore((s) => s.biomeMapLabels);
  const showKey = useUIStore((s) => s.showBiomeMapKey);
  const setLabels = useUIStore((s) => s.setBiomeMapLabels);
  const setShowKey = useUIStore((s) => s.setShowBiomeMapKey);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        className={`${previewButtonClass} flex min-h-6 items-center gap-1.5`}
      >
        <Tags className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Key and labels
        <ChevronDown className="h-3 w-3 shrink-0" aria-hidden />
      </button>
      {open && (
        <div
          id={id}
          role="group"
          aria-label="Key and labels"
          className={`absolute right-0 top-full z-20 mt-1 flex w-44 flex-col gap-2 p-3 ${previewHudPanelClass}`}
        >
          <PreviewControlGroup label="On the map">
            {LABEL_OPTIONS.map((option) => (
              <label key={option.value} className={previewCheckboxLabelClass}>
                <input
                  type="radio"
                  name={`${id}-labels`}
                  checked={labels === option.value}
                  onChange={() => setLabels(option.value)}
                  className="h-3.5 w-3.5 shrink-0 accent-tn-accent"
                />
                <span className="text-tn-text">{option.label}</span>
              </label>
            ))}
          </PreviewControlGroup>
          <div className="border-t border-tn-border pt-2">
            <PreviewCheckbox checked={showKey} onChange={setShowKey} label="Show key" />
          </div>
        </div>
      )}
    </div>
  );
}
