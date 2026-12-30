import { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { focusRing } from "@/components/ui/settingsPrimitives";
import { clearAvailableHytaleAssetFoldersCache } from "@/utils/hytaleAssetFolders";
import { clearHytaleAssetsInFolderCache } from "@/utils/getHytaleAssetsInFolder";
import { formatHytaleSyncToast, runHytaleAssetSync } from "@/utils/hytaleAssetSyncAction";
import {
  checkHytaleAssetStaleness,
  getHytaleAssetCacheRoot,
  showInFolder,
  type AssetStalenessInfo,
} from "@/utils/ipc";
import {
  resolveDefaultPreReleaseAssetsPath,
  resolveDefaultReleaseAssetsPath,
} from "@/utils/hytaleDefaultPaths";
import { isTauriRuntime } from "@/utils/platform";
import { useSettingsStore } from "@/stores/settingsStore";
import { useToastStore } from "@/stores/toastStore";

/**
 * Hytale asset *operations*, split out of Settings.
 *
 * Syncing, opening and repairing the cache are commands, not preferences —
 * Settings configures which source is used, this performs the work. Keeping
 * them together is what made the Settings dialog a mixture of configuration
 * and actions in the first place.
 */

function formatSyncedAt(syncedAt: string): string {
  const secs = Date.parse(syncedAt) / 1000;
  if (Number.isNaN(secs)) return syncedAt;
  const diff = Math.floor(Date.now() / 1000 - secs);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  const days = Math.floor(diff / 86400);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

const actionButton = (extra = "") =>
  `min-h-8 whitespace-nowrap rounded border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${focusRing} ${extra}`;

interface CheckedAssetSource {
  key: string;
  staleness: AssetStalenessInfo | null;
}

export function HytaleAssetsPanel() {
  const channel = useSettingsStore((s) => s.hytaleAssetSourceChannel);
  const releasePath = useSettingsStore((s) => s.hytaleReleaseAssetsPath);
  const preReleasePath = useSettingsStore((s) => s.hytalePreReleaseAssetsPath);
  const syncEnabled = useSettingsStore((s) => s.hytaleAssetSyncEnabled);
  const commonEnabled = useSettingsStore((s) => s.hytaleCommonAssetsEnabled);
  const commonPath = useSettingsStore((s) => s.hytaleCommonAssetsPath);
  const addToast = useToastStore((s) => s.addToast);

  const sourcePath = channel === "pre-release" ? preReleasePath : releasePath;
  const hasSource = sourcePath.trim().length > 0;
  const sourceKey = `${channel}:${sourcePath}`;
  const isDesktop = isTauriRuntime();

  const [cacheRoot, setCacheRoot] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [checkedSource, setCheckedSource] = useState<CheckedAssetSource | null>(null);
  const completedSync = useRef<CheckedAssetSource | null>(null);
  const [examplePreRelease, setExamplePreRelease] = useState("");
  const [exampleRelease, setExampleRelease] = useState("");

  useEffect(() => {
    if (!isDesktop) return;
    void getHytaleAssetCacheRoot().then(setCacheRoot).catch(() => setCacheRoot(""));
    void resolveDefaultPreReleaseAssetsPath().then(setExamplePreRelease).catch(() => {});
    void resolveDefaultReleaseAssetsPath().then(setExampleRelease).catch(() => {});
  }, [isDesktop]);

  useEffect(() => {
    if (!isDesktop || syncing) return;
    const syncedSource = completedSync.current;
    completedSync.current = null;
    if (!hasSource) return;

    let current = true;
    function report(staleness: AssetStalenessInfo | null) {
      if (current) setCheckedSource({ key: sourceKey, staleness });
    }

    // A completed sync already checked the source it wrote.
    if (syncedSource?.key === sourceKey) {
      report(syncedSource.staleness);
      return;
    }

    void checkHytaleAssetStaleness(sourcePath, channel)
      .then(report)
      .catch(() => report(null));
    return () => { current = false; };
  }, [channel, hasSource, isDesktop, sourceKey, sourcePath, syncing]);

  async function handleSync() {
    if (!isDesktop || !syncEnabled || !hasSource || syncing) return;
    try {
      setSyncing(true);
      setCheckedSource(null);
      const result = await runHytaleAssetSync({
        sourcePath,
        commonOverlayEnabled: commonEnabled,
        commonOverlayPath: commonPath,
        channel,
      });
      setCacheRoot(result.cacheRoot);
      completedSync.current = { key: sourceKey, staleness: result.staleness };
      addToast(formatHytaleSyncToast(result.result), "success");
    } catch (error) {
      addToast(`Failed to sync Hytale assets: ${error}`, "error");
    } finally {
      setSyncing(false);
    }
  }

  async function handleOpenCache() {
    if (!isDesktop || !cacheRoot) return;
    try {
      await showInFolder(cacheRoot);
    } catch (error) {
      addToast(`Could not open the Hytale asset cache: ${error}`, "error");
    }
  }

  function handleClearBrowserCache() {
    clearAvailableHytaleAssetFoldersCache("hytale-assets");
    clearHytaleAssetsInFolderCache("hytale-assets");
    addToast("Cleared cached Hytale asset folder listings.", "success");
  }

  const checkedCurrentSource = checkedSource?.key === sourceKey ? checkedSource : null;
  const staleness = checkedCurrentSource?.staleness;
  let status: string;
  let statusColor = "border-tn-border/50 text-tn-text-muted";
  if (syncing) {
    status = "Syncing Hytale assets…";
  } else if (!hasSource) {
    status = "Choose an asset source above.";
  } else if (!checkedCurrentSource) {
    status = "Checking the selected source…";
  } else if (!staleness || staleness.newestSourceSecs === null) {
    status = "Couldn’t read the selected source. Check the path above.";
    statusColor = "border-amber-500/40 bg-amber-500/10 text-amber-200";
  } else if (staleness.channelMismatch) {
    status = "The cache contains assets from another channel. Sync to switch channels.";
    statusColor = "border-amber-500/40 bg-amber-500/10 text-amber-200";
  } else if (!staleness.syncedAt) {
    status = "Sync to build the asset cache.";
  } else if (staleness.isStale) {
    status = "The source has changed. Sync to refresh the cache.";
    statusColor = "border-amber-500/40 bg-amber-500/10 text-amber-200";
  } else {
    status = `Cache is up to date. Last synced ${formatSyncedAt(staleness.syncedAt)}.`;
    statusColor = "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  }

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="assets-cache" className="flex flex-col gap-2">
        <h3 id="assets-cache" className="text-sm font-medium text-tn-text">
          Asset cache
        </h3>

        {isDesktop ? (
          <>
            <p role="status" className={`rounded border px-3 py-2 text-xs ${statusColor}`}>
              <span className="font-medium">{channel === "pre-release" ? "Pre-release" : "Release"}.</span>{" "}
              {status}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                readOnly
                aria-label="TerraNova cache folder"
                value={cacheRoot}
                placeholder="Cache folder unavailable"
                className="min-h-8 min-w-0 flex-[1_0_12rem] truncate rounded border border-tn-border bg-tn-bg px-2 font-mono text-[11px] text-tn-text-muted"
              />
              <button
                type="button"
                onClick={() => void handleOpenCache()}
                disabled={!cacheRoot}
                className={actionButton("border-tn-border bg-tn-bg hover:bg-tn-surface")}
              >
                Open cache
              </button>
              <button
                type="button"
                onClick={() => void handleSync()}
                disabled={!syncEnabled || !hasSource || syncing}
                aria-describedby={!syncEnabled && hasSource ? "hytale-sync-disabled" : undefined}
                className={actionButton("border-tn-accent text-tn-accent hover:bg-tn-accent/10")}
              >
                {syncing ? "Syncing…" : "Sync now"}
              </button>
            </div>
            {!syncEnabled && hasSource && (
              <p id="hytale-sync-disabled" className="text-xs text-tn-text-muted">
                Enable “Check for stale assets automatically” above to sync.
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-tn-text-muted">Open the desktop app to sync your installed Hytale assets.</p>
        )}

        <div>
          <button
            type="button"
            onClick={handleClearBrowserCache}
            className={actionButton("border-tn-border bg-tn-bg text-tn-text-muted hover:bg-tn-surface")}
          >
            Repair cache
          </button>
          <p className="mt-1 text-[11px] text-tn-text-muted">
            Clears cached folder listings. Use when the asset browser shows stale or missing folders.
          </p>
        </div>
      </section>

      {isDesktop && (
        <details className="rounded border border-tn-border/60 bg-tn-bg/60">
          <summary className={`cursor-pointer rounded px-3 py-2 text-xs text-tn-text ${focusRing}`}>
            Find your Hytale assets
          </summary>
          <div className="flex flex-col gap-2 p-3 pt-1 text-xs leading-relaxed text-tn-text-muted">
            <p><strong>Pre-release.</strong> Select <code>Assets.zip</code>.</p>
            {examplePreRelease && <p className="break-all font-mono text-[11px]">{examplePreRelease}</p>}
            <p><strong>Release.</strong> Select the <code>latest</code> folder or its <code>Assets.zip</code>.</p>
            {exampleRelease && <p className="break-all font-mono text-[11px]">{exampleRelease}</p>}
            <div className="flex items-start gap-2 text-amber-200">
              <AlertTriangle className="mt-px h-4 w-4 shrink-0" aria-hidden />
              <p>Allow 2–4 GB for the asset cache, depending on the channel and Common assets.</p>
            </div>
          </div>
        </details>
      )}
    </div>
  );
}
