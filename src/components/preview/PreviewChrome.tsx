import { memo, useCallback, type ReactNode, type RefObject } from "react";
import { Settings2 } from "lucide-react";
import { usePreviewStore } from "@/stores/previewStore";
import { useBridgeStore } from "@/stores/bridgeStore";
import { ToolbarButton } from "@/components/ui/editorChrome";
import { PreviewModeToggleGroup } from "./controls/PreviewControlPrimitives";
import { PreviewQuickToggles2D } from "./PreviewQuickToggles2D";
import { previewChromeBarClass } from "./previewChromeStyles";

interface PreviewChromeProps {
  /** Left side of the bar; scrolls sideways if it runs out of room. */
  children: ReactNode;
  settingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
  /** Lets a settings drawer hand focus back to the button that opened it. */
  settingsButtonRef?: RefObject<HTMLButtonElement | null>;
}

/** Top bar of the preview shell: a toolbar slot and the settings button. */
export function PreviewChrome({
  children,
  settingsOpen,
  onSettingsOpenChange,
  settingsButtonRef,
}: PreviewChromeProps) {
  const toggleSettings = useCallback(() => {
    onSettingsOpenChange(!settingsOpen);
  }, [onSettingsOpenChange, settingsOpen]);

  return (
    <div className={`h-9 ${previewChromeBarClass}`}>
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">{children}</div>

      <ToolbarButton
        ref={settingsButtonRef}
        active={settingsOpen}
        aria-expanded={settingsOpen}
        onClick={toggleSettings}
        title={settingsOpen ? "Hide preview settings" : "Show preview settings"}
        aria-label={settingsOpen ? "Hide preview settings" : "Show preview settings"}
        icon={<Settings2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />}
        className="shrink-0"
      >
        Settings
      </ToolbarButton>
    </div>
  );
}

/** Toolbar for density previews: the view mode switch and the 2D quick toggles. */
export const PreviewModeToolbar = memo(function PreviewModeToolbar() {
  const mode = usePreviewStore((s) => s.mode);
  const setMode = usePreviewStore((s) => s.setMode);
  const isLoading = usePreviewStore((s) => s.isLoading);
  const isVoxelLoading = usePreviewStore((s) => s.isVoxelLoading);
  const voxelMeshData = usePreviewStore((s) => s.voxelMeshData);
  const isWorldLoading = usePreviewStore((s) => s.isWorldLoading);
  const bridgeConnected = useBridgeStore((s) => s.connected);

  const anyLoading = isLoading || (isVoxelLoading && !voxelMeshData) || isWorldLoading;

  return (
    <>
      <PreviewModeToggleGroup
        mode={mode}
        onModeChange={setMode}
        bridgeConnected={bridgeConnected}
        loading={anyLoading}
      />
      {mode === "2d" ? <PreviewQuickToggles2D /> : null}
    </>
  );
});

/** Toolbar for contexts with a single view: just says what is being previewed. */
export function PreviewToolbarTitle({ children }: { children: ReactNode }) {
  return <span className="text-[11px] text-tn-text-muted">{children}</span>;
}
