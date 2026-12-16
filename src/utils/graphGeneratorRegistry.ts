import { prepareGraphGenerator } from "@/utils/graphGeneratorPrepare";
import { getHytaleAssetCacheRoot, pathExists, readAssetFile } from "@/utils/ipc";

/** Prepared graph generator assets by name, loaded from the project or the game asset cache. */
const loaded = new Map<string, unknown>();
const pending = new Map<string, Promise<void>>();

async function tryLoad(file: string, name: string): Promise<boolean> {
  try {
    if (!(await pathExists(file))) return false;
    const json = await readAssetFile(file);
    if (!json || typeof json !== "object" || Array.isArray(json)) return false;
    loaded.set(name, prepareGraphGenerator(json));
    return true;
  } catch {
    return false;
  }
}

async function loadFromDisk(name: string, projectPath: string | null): Promise<void> {
  const rel = `Server/HytaleGenerator/GraphGenerators/${name}.json`;
  if (projectPath && (await tryLoad(`${projectPath.replace(/\\/g, "/")}/${rel}`, name))) return;
  try {
    const cacheRoot = await getHytaleAssetCacheRoot();
    await tryLoad(`${cacheRoot.replace(/\\/g, "/")}/${rel}`, name);
  } catch {
    // No game asset cache (browser development).
  }
}

/** Loads the named graph generators that are not loaded yet. A name that is not found stays missing. */
export async function ensureGraphGeneratorsLoaded(names: string[], projectPath?: string | null): Promise<void> {
  await Promise.all(
    names
      .filter((name) => name && !loaded.has(name))
      .map((name) => {
        let load = pending.get(name);
        if (!load) {
          load = loadFromDisk(name, projectPath ?? null).finally(() => pending.delete(name));
          pending.set(name, load);
        }
        return load;
      }),
  );
}

export function resolveGraphGeneratorsFromCache(names: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const name of names) {
    const generator = loaded.get(name);
    if (generator) out[name] = generator;
  }
  return out;
}

/** True when the named generator has been loaded, so its caves are carved. */
export function isGraphGeneratorLoaded(name: string | null): boolean {
  return !!name && loaded.has(name);
}

/** Registers a generator asset directly (tests, and checks in a browser without the desktop file access). */
export function registerGraphGenerator(name: string, generator: unknown): void {
  loaded.set(name, prepareGraphGenerator(generator));
}

/** For tests and for a project switch. */
export function clearGraphGeneratorCache(): void {
  loaded.clear();
}
