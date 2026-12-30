import { Info } from "lucide-react";
import { appNestedCardClass } from "@/components/ui/surfaceStyles";
import { useUIStore } from "@/stores/uiStore";
import type { CaveGraphBand } from "@/utils/caveGraphBands";
import type { ApproximatedPreviewNode } from "@/utils/graphDiagnostics";

interface PreviewApproximatedCalloutProps {
  nodes: ApproximatedPreviewNode[];
  /** Cave graphs on the preview path. */
  caveBands?: CaveGraphBand[];
  /** Node ids of the cave graphs that are carved approximately; the rest are not carved at all. */
  carvedCaveIds?: ReadonlySet<string>;
}

/** One sentence per cave graph: what the preview shows, and where the game can carve, in world heights. */
export function describeCaveBand(band: CaveGraphBand, carved = false): string {
  const source = band.generator ? ` (${band.generator})` : "";
  const shown = carved
    ? `Caves${source} are approximate: the tunnel size and depth are the game's, the layout is not.`
    : `Caves${source} are not carved here.`;
  if (band.minY === null || band.maxY === null) {
    return `${shown} No depth band limits them in this graph.`;
  }
  const low = Math.round(Math.min(band.minY, band.maxY));
  const high = Math.round(Math.max(band.minY, band.maxY));
  return `${shown} In game they can appear between heights ${low} and ${high}.`;
}

export function PreviewApproximatedCallout({ nodes, caveBands = [], carvedCaveIds }: PreviewApproximatedCalloutProps) {
  if (nodes.length === 0 && caveBands.length === 0) return null;

  // A cave graph gets its own sentence below, so it is not also listed here.
  const caveNodeIds = new Set(caveBands.map((band) => band.nodeId));
  const listed = nodes.filter((node) => !caveNodeIds.has(node.id));
  const visible = listed.slice(0, 3);
  const remaining = listed.length - visible.length;

  const openIssues = () => {
    const { sidebarExpanded, toggleSection } = useUIStore.getState();
    if (!sidebarExpanded.validation) toggleSection("validation");
  };

  return (
    <div className={`absolute bottom-3 left-3 right-3 z-20 max-w-md ${appNestedCardClass} px-3 py-2.5`}>
      <div className="flex items-start gap-2">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-tn-text">Approximated preview</p>
          {listed.length > 0 && (
            <p className="text-[11px] text-tn-text-muted leading-relaxed mt-0.5">
              In-game results may differ for:
              {" "}
              {visible.map((n, i) => (
                <span key={n.id}>
                  {i > 0 ? ", " : ""}
                  <span className="text-tn-text">{n.label}</span>
                  <span className="text-tn-text-muted/80"> ({n.type})</span>
                </span>
              ))}
              {remaining > 0 ? ` and ${remaining} more` : ""}.
            </p>
          )}
          {caveBands.map((band) => (
            <p key={band.nodeId} className="text-[11px] text-tn-text-muted leading-relaxed mt-0.5 tabular-nums">
              {describeCaveBand(band, carvedCaveIds?.has(band.nodeId) ?? false)}
            </p>
          ))}
          <button
            type="button"
            onClick={openIssues}
            className="mt-1.5 text-[11px] font-medium text-tn-accent hover:underline"
          >
            Open Issues panel
          </button>
        </div>
      </div>
    </div>
  );
}
