import { focusRing } from "@/components/ui/settingsPrimitives";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { useEditorStore } from "@/stores/editorStore";
import { useBiomeSelectorPreview } from "@/hooks/useBiomeSelectorPreview";
import { previewCalloutClasses, previewHudChipActiveClass, previewHudChipClass } from "@/components/ui/surfaceStyles";
import { biomeColor } from "@/utils/biomeRangeColors";
import { validateBiomeRanges } from "@/utils/biomeRangeDomain";
import { biomeLabelAnchors, placeBiomeLabels, shortBiomeNames } from "@/utils/biomeMapLabels";
import { biomeAtMapPixel, formatSharePercent, sampledBiomeShare, type SampledBiomeShare } from "@/utils/biomeSelectorPreview";
import { useElementWidth } from "@/hooks/useElementWidth";
import { useUIStore } from "@/stores/uiStore";
import { BiomeMapLabelMenu } from "./BiomeMapLabelMenu";
import { BiomeMark } from "./BiomeMark";

const RESOLUTIONS = [32, 64, 128] as const;

/** How strongly the rest of the map recedes while one biome is pointed out. */
const DIM_ALPHA = 170;

function shareName(s: SampledBiomeShare): string {
  if (!s.isFallback) return s.biome;
  return s.biome ? `Fallback (${s.biome})` : "No biome (no fallback set)";
}

export function BiomeSelectorMapPanel() {
  const nodes = useEditorStore((s) => s.nodes);
  const edges = useEditorStore((s) => s.edges);
  const biomeRanges = useEditorStore((s) => s.biomeRanges);
  const noiseRangeConfig = useEditorStore((s) => s.noiseRangeConfig);
  const setSelectedBiomeIndex = useEditorStore((s) => s.setSelectedBiomeIndex);
  const selectedBiomeIndex = useEditorStore((s) => s.selectedBiomeIndex);

  const [resolution, setResolution] = useState<(typeof RESOLUTIONS)[number]>(64);
  const [tooltip, setTooltip] = useState<string | null>(null);
  const highlighted = useUIStore((s) => s.highlightedBiome);
  const setHighlighted = useUIStore((s) => s.setHighlightedBiome);
  const labelMode = useUIStore((s) => s.biomeMapLabels);
  const showKey = useUIStore((s) => s.showBiomeMapKey);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dimRef = useRef<HTMLCanvasElement>(null);
  const mapBoxRef = useRef<HTMLDivElement>(null);
  const mapBoxWidth = useElementWidth(mapBoxRef);

  const validation = validateBiomeRanges(biomeRanges, noiseRangeConfig);
  const hasCoverageIssues = validation.gaps.length > 0 || validation.overlaps.length > 0;

  const { map, imageData, loading } = useBiomeSelectorPreview({
    nodes,
    edges,
    ranges: biomeRanges,
    defaultBiome: noiseRangeConfig?.DefaultBiome ?? "",
    resolution,
    transitionDistance: noiseRangeConfig?.DefaultTransitionDistance ?? 0,
    enabled: biomeRanges.length > 0 && nodes.length > 0,
  });

  const defaultBiome = noiseRangeConfig?.DefaultBiome ?? "";
  const shares = useMemo(
    () => (map ? sampledBiomeShare(map, biomeRanges, defaultBiome) : null),
    [map, biomeRanges, defaultBiome],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageData) return;
    canvas.width = imageData.width;
    canvas.height = imageData.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.putImageData(imageData, 0, 0);
  }, [imageData]);

  // Nothing to point out when the biome is not on this map.
  const dimmed = highlighted !== null && (shares?.some((s) => (s.index ?? -1) === highlighted && s.share > 0) ?? false);

  // Leaving the panel while pointing at a biome must not leave it pointed out.
  useEffect(() => () => setHighlighted(null), [setHighlighted]);

  // Cover every other biome while one is pointed at. The last cover stays in
  // place while it fades out.
  useEffect(() => {
    const ctx = dimRef.current?.getContext("2d");
    if (!dimRef.current || !ctx || !map || !dimmed) return;
    dimRef.current.width = map.width;
    dimRef.current.height = map.height;
    const cover = ctx.createImageData(map.width, map.height);
    for (let i = 0; i < map.biomeIndices.length; i++) {
      if (map.biomeIndices[i] !== highlighted) cover.data[i * 4 + 3] = DIM_ALPHA;
    }
    ctx.putImageData(cover, 0, 0);
  }, [map, highlighted, dimmed]);

  const anchors = useMemo(() => (map ? biomeLabelAnchors(map) : []), [map]);
  const labels = useMemo(() => {
    if (!map || !shares) return [];
    const names = shortBiomeNames(shares.map((s) => s.biome));
    // Numbers are the rows of the key, so both always agree.
    return placeBiomeLabels(anchors, map.width, mapBoxWidth, labelMode, (index) => {
      const row = shares.findIndex((s) => (s.index ?? -1) === index);
      return { number: row + 1, name: names[row] ?? "" };
    });
  }, [anchors, map, shares, mapBoxWidth, labelMode]);

  const mapDescription = shares
    ? `Biome selector map: ${shares.filter((s) => s.share > 0).map((s) => `${shareName(s)} ${formatSharePercent(s.share)}`).join(", ")}`
    : "Biome selector map preview";

  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!map) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor(((e.clientX - rect.left) / rect.width) * map.width);
      const y = Math.floor(((e.clientY - rect.top) / rect.height) * map.height);
      const hit = biomeAtMapPixel(
        map,
        biomeRanges,
        noiseRangeConfig?.DefaultBiome ?? "",
        x,
        y,
      );
      if (hit.index !== null) setSelectedBiomeIndex(hit.index);
      setTooltip(`${hit.biome} @ noise ${hit.noise.toFixed(3)}`);
    },
    [map, biomeRanges, noiseRangeConfig, setSelectedBiomeIndex],
  );

  return (
    <div className="flex flex-col gap-2">
      {hasCoverageIssues && (
        <div className={`flex items-start gap-2 rounded border px-2 py-1.5 text-[10px] ${previewCalloutClasses.warning}`}>
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <p>Fix range gaps or overlaps before trusting the selector map.</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1">
        {RESOLUTIONS.map((res) => (
          <button
            key={res}
            type="button"
            onClick={() => setResolution(res)}
            aria-pressed={resolution === res}
            className={resolution === res ? previewHudChipActiveClass : previewHudChipClass}
          >
            {res}×{res}
          </button>
        ))}
        <div className="ml-auto">
          <BiomeMapLabelMenu />
        </div>
      </div>

      {/* The key sits beside the map and wraps below it when the panel is narrow. */}
      <div className="flex flex-wrap items-start gap-3">
        <div
          ref={mapBoxRef}
          className="relative aspect-square min-w-0 max-w-96 flex-[3_1_14rem] overflow-hidden rounded border border-tn-border bg-black/30"
        >
          {!loading && !imageData && (
            <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-[11px] text-tn-text-muted">
              Add a selector Density graph on the canvas below to preview biome regions.
            </div>
          )}
          <canvas
            ref={canvasRef}
            className="h-full w-full cursor-crosshair object-contain [image-rendering:pixelated]"
            onClick={handleCanvasClick}
            role="img"
            aria-label={mapDescription}
          />
          <canvas
            ref={dimRef}
            className={`pointer-events-none absolute inset-0 h-full w-full [image-rendering:pixelated] transition-opacity duration-150 motion-reduce:transition-none ${
              dimmed ? "opacity-100" : "opacity-0"
            }`}
            aria-hidden
          />
          {/* Labels cover a little of the map on purpose: they name what is under them, and the menu turns them off. */}
          {imageData && labels.map((label) => (
            <BiomeMark
              key={label.index}
              text={label.text}
              aria-hidden
              data-biome-label={label.index}
              className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 transition-opacity duration-150 motion-reduce:transition-none ${
                dimmed && highlighted !== label.index ? "opacity-30" : ""
              }`}
              style={{ left: label.x, top: label.y }}
            />
          ))}
          {/* Only before the first map: a cover that came and went on every edit would flicker. */}
          {loading && !imageData && (
            <div className="absolute inset-0 flex items-center justify-center bg-tn-panel/80">
              <Loader2 className="h-4 w-4 animate-spin text-tn-text-muted motion-reduce:animate-none" aria-label="Sampling the selector" />
            </div>
          )}
        </div>

        {showKey && shares && shares.length > 0 && (
          <div className="flex min-w-0 flex-[2_1_11rem] flex-col gap-1">
            <p className="flex justify-between gap-2 px-1.5 text-[11px] text-tn-text-muted">
              <span>Biome</span>
              <span>Share of map</span>
            </p>
            <ul className="flex max-h-60 flex-col overflow-y-auto">
              {shares.map((s, row) => {
                const name = shareName(s);
                const mapIndex = s.index ?? -1;
                const entry = (
                  <>
                    {labelMode !== "off" && <BiomeMark text={String(row + 1)} />}
                    <span
                      className={`h-3 w-3 shrink-0 rounded-sm ${s.isFallback ? "outline-dashed outline-1 outline-offset-1 outline-tn-text-muted" : ""}`}
                      style={{ backgroundColor: biomeColor(s.biome || "default") }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-left" title={name}>{name}</span>
                    <span className="shrink-0 tabular-nums text-tn-text">{formatSharePercent(s.share)}</span>
                  </>
                );
                const rowClass = "flex min-h-7 w-full items-center gap-2 rounded px-1.5 py-0.5 text-[11px] text-tn-text-muted";
                return (
                  <li
                    key={s.isFallback ? "__fallback__" : s.index}
                    onPointerEnter={() => setHighlighted(mapIndex)}
                    onPointerLeave={() => setHighlighted(null)}
                  >
                    {s.index === null ? (
                      <div className={rowClass}>{entry}</div>
                    ) : (
                      // Same action as clicking that biome on the map, reachable by keyboard.
                      <button
                        type="button"
                        onClick={() => setSelectedBiomeIndex(s.index)}
                        onFocus={(e) => {
                          if (e.currentTarget.matches(":focus-visible")) setHighlighted(mapIndex);
                        }}
                        onBlur={() => setHighlighted(null)}
                        aria-pressed={selectedBiomeIndex === s.index}
                        title={`Select the ${name} range`}
                        className={`${rowClass} hover:bg-white/5 hover:text-tn-text ${focusRing} -outline-offset-2 ${
                          selectedBiomeIndex === s.index ? "bg-white/10 text-tn-text" : highlighted === s.index ? "bg-white/5" : ""
                        }`}
                      >
                        {entry}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <p className="min-h-4 font-mono text-[11px] text-tn-text-muted" aria-live="polite">{tooltip}</p>
    </div>
  );
}
