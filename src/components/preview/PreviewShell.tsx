import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePreviewStore } from "@/stores/previewStore";
import { useElementWidth } from "@/hooks/useElementWidth";
import { inspectorLayoutKey, inspectorPlacement } from "@/utils/previewLayout";
import { layoutPickerClearStyle } from "@/components/editor/layoutPickerClearStyle";
import { PreviewChrome } from "./PreviewChrome";
import { PreviewControlsSidebar } from "./PreviewControlsSidebar";
import { PreviewSettingsDrawer } from "./PreviewSettingsDrawer";

interface PreviewShellProps {
  /** Left side of the top bar: mode switches, quick toggles, or a title. */
  toolbar: ReactNode;
  /** Settings for this preview. Docked beside the viewport, or a drawer when narrow. */
  inspector: ReactNode;
  /** Accessible name for the inspector, e.g. "Material preview settings". */
  inspectorLabel?: string;
  /** The preview itself, plus anything that belongs under it. */
  viewport: ReactNode;
}

/**
 * The one frame every preview is drawn in: a top bar, a settings inspector and
 * a viewport. Each editing context passes its own content for the three slots.
 *
 * The inspector's open state is remembered per layout in the store, so it
 * survives switching between split and full preview. When the panel is too
 * narrow to dock the inspector it opens as a drawer instead; that drawer
 * starts closed and never changes the remembered choice.
 */
export function PreviewShell({
  toolbar,
  inspector,
  inspectorLabel = "Preview settings",
  viewport,
}: PreviewShellProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const placement = inspectorPlacement(useElementWidth(rootRef));

  const layoutKey = usePreviewStore((s) => inspectorLayoutKey(s.viewMode));
  const dockedOpen = usePreviewStore((s) => (layoutKey === "split" ? s.inspectorOpenSplit : s.inspectorOpenFull));
  const setInspectorOpen = usePreviewStore((s) => s.setInspectorOpen);
  const setDockedOpen = useCallback(
    (open: boolean) => setInspectorOpen(layoutKey, open),
    [layoutKey, setInspectorOpen],
  );

  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    if (placement === "docked") setDrawerOpen(false);
  }, [placement]);

  // Leave room for the floating layout picker's resting place. In a stacked
  // split the graph is above the preview, so only the bottom edge is shared.
  const stackedSplit = usePreviewStore((s) => s.viewMode === "split" && s.splitDirection === "horizontal");
  const clearStyle = stackedSplit
    ? { paddingBottom: layoutPickerClearStyle.paddingBottom }
    : layoutPickerClearStyle;

  const isDrawer = placement === "drawer";
  const settingsOpen = isDrawer ? drawerOpen : dockedOpen;
  const setSettingsOpen = isDrawer ? setDrawerOpen : setDockedOpen;

  return (
    <div
      ref={rootRef}
      className="relative flex h-full flex-col overflow-hidden bg-tn-bg"
      data-inspector-placement={placement}
    >
      <PreviewChrome
        settingsOpen={settingsOpen}
        onSettingsOpenChange={setSettingsOpen}
        settingsButtonRef={settingsButtonRef}
      >
        {toolbar}
      </PreviewChrome>

      <div className="flex min-h-0 min-w-0 flex-1 flex-row overflow-hidden" style={clearStyle}>
        {!isDrawer && (
          <PreviewControlsSidebar
            collapsed={!dockedOpen}
            onCollapsedChange={(collapsed) => setDockedOpen(!collapsed)}
            ariaLabel={inspectorLabel}
          >
            {inspector}
          </PreviewControlsSidebar>
        )}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{viewport}</div>
      </div>

      {isDrawer && (
        <PreviewSettingsDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          title={inspectorLabel}
          returnFocusRef={settingsButtonRef}
        >
          {inspector}
        </PreviewSettingsDrawer>
      )}
    </div>
  );
}
