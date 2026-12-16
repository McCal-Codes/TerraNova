import { focusRing } from "@/components/ui/settingsPrimitives";
import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import { compareNodeOptions } from "@/utils/compareNodeOptions";
import { usePreviewStore, type PreviewMode } from "@/stores/previewStore";
import { useEditorStore } from "@/stores/editorStore";
import { useComparisonEvaluation } from "@/hooks/useComparisonEvaluation";
import { getColormap } from "@/utils/colormaps";
import { normalizeToScale, sharedScale, type ValueRange } from "@/utils/compareScale";
import { ComparisonChrome } from "./ComparisonChrome";
import { layoutPickerClearStyle } from "@/components/editor/layoutPickerClearStyle";
import { PreviewSettingsDrawer } from "./PreviewSettingsDrawer";
import { ComparisonControls } from "./controls/ComparisonControls";

const Preview3DLazy = lazy(() =>
  import("./Preview3D").then((m) => ({ default: m.Preview3D })),
);

function ComparePane({
  label,
  nodeId,
  setNodeId,
  paneMode,
  setPaneMode,
  values,
  minValue,
  maxValue,
  scale,
  scaleIsShared,
  isLoading,
}: {
  label: string;
  nodeId: string | null;
  setNodeId: (id: string | null) => void;
  paneMode: PreviewMode;
  setPaneMode: (mode: PreviewMode) => void;
  values: Float32Array | null;
  minValue: number;
  maxValue: number;
  /** Range the colors are stretched over; the pane's own range unless shared. */
  scale: ValueRange;
  scaleIsShared: boolean;
  isLoading: boolean;
}) {
  const nodes = useEditorStore((s) => s.nodes);
  const colormap = usePreviewStore((s) => s.colormap);
  const resolution = usePreviewStore((s) => s.resolution);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handle3DCanvasRef = useCallback((el: HTMLCanvasElement | null) => {
    canvasRef.current = el;
  }, []);

  const nodeOptions = useMemo(() => compareNodeOptions(nodes), [nodes]);
  const paneModeLabel = paneMode === "2d" ? "2D" : paneMode === "3d" ? "3D" : "Voxel";

  return (
    <div className="flex-1 min-w-0 flex flex-col border-r border-tn-border last:border-r-0 overflow-hidden">
      <div className="shrink-0 flex items-center gap-2 px-2 py-1.5 bg-tn-surface border-b border-tn-border">
        <span className="text-xs font-bold text-tn-accent" aria-hidden>{label}</span>

        <select
          value={nodeId ?? "__none__"}
          onChange={(e) => setNodeId(e.target.value === "__none__" ? null : e.target.value)}
          aria-label={`Node shown in pane ${label}`}
          className={`flex-1 min-w-0 bg-tn-panel border border-tn-border rounded px-2 py-1 text-[11px] text-tn-text truncate ${focusRing}`}
        >
          <option value="__none__">Select node…</option>
          {nodeOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => {
            const modes: ("2d" | "3d" | "voxel")[] = ["2d", "3d", "voxel"];
            const idx = modes.indexOf(paneMode as "2d" | "3d" | "voxel");
            setPaneMode(modes[(idx + 1) % modes.length]);
          }}
          aria-label={`Pane ${label} view: ${paneModeLabel}. Switch view`}
          title="Switch between 2D, 3D and Voxel"
          className={`shrink-0 px-2 py-1 text-[11px] rounded bg-tn-panel text-tn-text-muted hover:text-tn-text hover:bg-white/5 border border-tn-border ${focusRing}`}
        >
          {paneModeLabel}
        </button>

        {isLoading && (
          <span
            role="status"
            aria-label={`Pane ${label} is updating`}
            className="inline-block h-3 w-3 shrink-0 rounded-full border-2 border-tn-accent border-t-transparent animate-spin motion-reduce:animate-none"
          />
        )}
      </div>

      <div className="flex-1 min-h-0 relative">
        {!nodeId && (
          <div className="flex h-full items-center justify-center p-4 text-center text-xs text-tn-text-muted">
            Select a node to preview
          </div>
        )}

        {nodeId && !values && !isLoading && (
          <div className="flex h-full items-center justify-center p-4 text-center text-xs text-tn-text-muted">
            No data
          </div>
        )}

        {nodeId && values && (
          <ComparePreview
            mode={paneMode}
            values={values}
            minValue={minValue}
            maxValue={maxValue}
            scale={scale}
            scaleIsShared={scaleIsShared}
            resolution={resolution}
            colormap={colormap}
            canvasRef={canvasRef}
            handle3DCanvasRef={handle3DCanvasRef}
          />
        )}
      </div>
    </div>
  );
}

function ComparePreview({
  mode,
  values,
  minValue,
  maxValue,
  scale,
  scaleIsShared,
  resolution,
  colormap,
  canvasRef,
  handle3DCanvasRef,
}: {
  mode: PreviewMode;
  values: Float32Array;
  minValue: number;
  maxValue: number;
  scale: ValueRange;
  scaleIsShared: boolean;
  resolution: number;
  colormap: string;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  handle3DCanvasRef: (el: HTMLCanvasElement | null) => void;
}) {
  const cm = getColormap(colormap as Parameters<typeof getColormap>[0]);

  if (mode === "3d") {
    return (
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center text-[11px] text-tn-text-muted">
            Loading 3D preview…
          </div>
        }
      >
        <Preview3DLazy onCanvasRef={handle3DCanvasRef} />
      </Suspense>
    );
  }

  return (
    <div className="flex h-full flex-col" style={layoutPickerClearStyle}>
      {/* The readout sits beside the image, not on it, so it never hides data. */}
      <dl className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 border-b border-tn-border px-3 py-1.5 font-mono text-[11px] tabular-nums text-tn-text-muted">
        <div className="flex gap-1.5 whitespace-nowrap"><dt>min</dt><dd className="text-tn-text">{minValue.toFixed(3)}</dd></div>
        <div className="flex gap-1.5 whitespace-nowrap"><dt>max</dt><dd className="text-tn-text">{maxValue.toFixed(3)}</dd></div>
        <div className="flex gap-1.5 whitespace-nowrap">
          <dt>scale</dt>
          <dd className="text-tn-text">
            {scaleIsShared ? `shared, ${scale.min.toFixed(3)} to ${scale.max.toFixed(3)}` : "own"}
          </dd>
        </div>
      </dl>
      <div className="min-h-0 flex-1 p-3">
      <canvas
        role="img"
        aria-label={`Heatmap, values ${minValue.toFixed(3)} to ${maxValue.toFixed(3)}`}
        ref={(el) => {
          if (canvasRef && "current" in canvasRef) {
            (canvasRef as React.MutableRefObject<HTMLCanvasElement | null>).current = el;
          }
          if (!el) return;
          const n = resolution;
          el.width = n;
          el.height = n;
          const ctx = el.getContext("2d");
          if (!ctx) return;

          const imageData = ctx.createImageData(n, n);
          for (let i = 0; i < values.length; i++) {
            const [r, g, b] = cm.ramp(normalizeToScale(values[i], scale));
            const pixel = i * 4;
            imageData.data[pixel] = r;
            imageData.data[pixel + 1] = g;
            imageData.data[pixel + 2] = b;
            imageData.data[pixel + 3] = 255;
          }

          ctx.putImageData(imageData, 0, 0);
        }}
        // object-contain keeps the square sample grid square at any pane shape.
        className="block h-full w-full object-contain"
        style={{ imageRendering: "pixelated" }}
      />
      </div>
    </div>
  );
}

export function ComparisonView() {
  useComparisonEvaluation();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);

  const compareNodeA = usePreviewStore((s) => s.compareNodeA);
  const compareNodeB = usePreviewStore((s) => s.compareNodeB);
  const setCompareNodeA = usePreviewStore((s) => s.setCompareNodeA);
  const setCompareNodeB = usePreviewStore((s) => s.setCompareNodeB);
  const compareModeA = usePreviewStore((s) => s.compareModeA);
  const compareModeB = usePreviewStore((s) => s.compareModeB);
  const setCompareModeA = usePreviewStore((s) => s.setCompareModeA);
  const setCompareModeB = usePreviewStore((s) => s.setCompareModeB);
  const compareValuesA = usePreviewStore((s) => s.compareValuesA);
  const compareValuesB = usePreviewStore((s) => s.compareValuesB);
  const compareMinA = usePreviewStore((s) => s.compareMinA);
  const compareMaxA = usePreviewStore((s) => s.compareMaxA);
  const compareMinB = usePreviewStore((s) => s.compareMinB);
  const compareMaxB = usePreviewStore((s) => s.compareMaxB);
  const compareLoadingA = usePreviewStore((s) => s.compareLoadingA);
  const compareLoadingB = usePreviewStore((s) => s.compareLoadingB);
  const compareSharedScale = usePreviewStore((s) => s.compareSharedScale);

  // A pane whose node was deleted goes back to "Select a node" instead of
  // keeping the last image of something that no longer exists.
  const nodes = useEditorStore((s) => s.nodes);
  useEffect(() => {
    const ids = new Set(nodes.map((n) => n.id));
    if (compareNodeA && !ids.has(compareNodeA)) setCompareNodeA(null);
    if (compareNodeB && !ids.has(compareNodeB)) setCompareNodeB(null);
  }, [nodes, compareNodeA, compareNodeB, setCompareNodeA, setCompareNodeB]);

  const rangeA = useMemo(() => ({ min: compareMinA, max: compareMaxA }), [compareMinA, compareMaxA]);
  const rangeB = useMemo(() => ({ min: compareMinB, max: compareMaxB }), [compareMinB, compareMaxB]);
  // Only share when both panes have data; otherwise an empty pane's 0..0
  // default would drag the other pane's scale toward zero.
  const shared = useMemo(
    () =>
      compareSharedScale && compareNodeA && compareNodeB && compareValuesA && compareValuesB
        ? sharedScale(rangeA, rangeB)
        : null,
    [compareSharedScale, compareNodeA, compareNodeB, compareValuesA, compareValuesB, rangeA, rangeB],
  );

  return (
    <div className="flex flex-col h-full overflow-hidden bg-tn-bg">
      <ComparisonChrome
        settingsOpen={settingsOpen}
        onSettingsOpenChange={setSettingsOpen}
        settingsButtonRef={settingsButtonRef}
      />

      <div className="relative flex-1 min-h-0 flex">
        <ComparePane
          label="A"
          nodeId={compareNodeA}
          setNodeId={setCompareNodeA}
          paneMode={compareModeA}
          setPaneMode={setCompareModeA}
          values={compareValuesA}
          minValue={compareMinA}
          maxValue={compareMaxA}
          scale={shared ?? rangeA}
          scaleIsShared={shared !== null}
          isLoading={compareLoadingA}
        />
        <ComparePane
          label="B"
          nodeId={compareNodeB}
          setNodeId={setCompareNodeB}
          paneMode={compareModeB}
          setPaneMode={setCompareModeB}
          values={compareValuesB}
          minValue={compareMinB}
          maxValue={compareMaxB}
          scale={shared ?? rangeB}
          scaleIsShared={shared !== null}
          isLoading={compareLoadingB}
        />

        <PreviewSettingsDrawer
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          returnFocusRef={settingsButtonRef}
          title="Compare settings"
        >
          <ComparisonControls />
        </PreviewSettingsDrawer>
      </div>
    </div>
  );
}
