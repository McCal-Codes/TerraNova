import type { Node, Edge } from "@xyflow/react";
import type { FrameworkPositions } from "@/utils/density/gamePositions";
import type { EvaluationOptions } from "@/utils/densityEvaluator";
import {
  collectExternalImportedNames,
  ensureDensityExportsLoaded,
  resolveDensityExportsFromCache,
} from "@/utils/densityExportRegistry";
import { collectGraphGeneratorNames } from "@/utils/graphGeneratorPrepare";
import { ensureGraphGeneratorsLoaded, resolveGraphGeneratorsFromCache } from "@/utils/graphGeneratorRegistry";
import { getDensityImportStatus } from "@/utils/previewPipelineSnapshot";
import { usePreviewStore } from "@/stores/previewStore";
import { isPreviewWorkerLoggingEnabled, previewWorkerLog } from "@/utils/previewWorkerLog";

export interface BuildDensityEvalOptionsParams {
  nodes: Node[];
  edges: Edge[];
  contentFields?: Record<string, number>;
  /** SeedBox root. Omitted means an unseeded root, not "skip seeding". */
  worldSeed?: string;
  projectPath?: string | null;
  /** When false, only use already-cached exports (sync path). */
  loadMissing?: boolean;
  /** MaterialProvider section — merged for Imported density resolution only. */
  biomeSections?: Record<string, { nodes: Node[]; edges: Edge[] }> | null;
  /** Carve approximate caves for Graph nodes. Defaults to the preview setting. */
  approximateCaves?: boolean;
  /** Position lists from the world structure's Framework (see `frameworkPositionsOf`). */
  frameworkPositions?: FrameworkPositions;
}

/** How many imports deep the loader follows before giving up on a cycle. */
const MAX_IMPORT_DEPTH = 8;

function mergeImportGraph(
  nodes: Node[],
  edges: Edge[],
  biomeSections?: Record<string, { nodes: Node[]; edges: Edge[] }> | null,
): { nodes: Node[]; edges: Edge[] } {
  const material = biomeSections?.MaterialProvider;
  if (!material || material.nodes.length === 0) return { nodes, edges };
  return {
    nodes: [...nodes, ...material.nodes],
    edges: [...edges, ...material.edges],
  };
}

/** Build evaluation options with resolved external Imported density exports. */
export async function buildDensityEvalOptions(
  params: BuildDensityEvalOptionsParams,
): Promise<EvaluationOptions> {
  const { nodes, edges, contentFields, worldSeed, projectPath, loadMissing = true, biomeSections } = params;
  const merged = mergeImportGraph(nodes, edges, biomeSections);
  const importNames = collectExternalImportedNames(merged.nodes, merged.edges);

  // An export can import others (the game's Biome-Map does), so follow the chain.
  let pending = importNames.slice();
  for (let depth = 0; pending.length > 0 && depth < MAX_IMPORT_DEPTH; depth++) {
    if (loadMissing) await ensureDensityExportsLoaded(pending, projectPath ?? null);
    const loaded = resolveDensityExportsFromCache(pending);
    pending = [];
    for (const graph of Object.values(loaded)) {
      for (const name of collectExternalImportedNames(graph.nodes, graph.edges)) {
        if (importNames.includes(name)) continue;
        importNames.push(name);
        pending.push(name);
      }
    }
  }

  const externalDensityExports = importNames.length > 0
    ? resolveDensityExportsFromCache(importNames)
    : undefined;

  // Cave graphs: the generator assets named by Graph nodes, here or in an imported density.
  const approximateCaves = params.approximateCaves ?? usePreviewStore.getState().approximateCaves;
  const generatorNames = approximateCaves
    ? collectGraphGeneratorNames([
        ...merged.nodes,
        ...Object.values(externalDensityExports ?? {}).flatMap((graph) => graph.nodes),
      ])
    : [];
  if (loadMissing && generatorNames.length > 0) {
    await ensureGraphGeneratorsLoaded(generatorNames, projectPath ?? null);
  }
  const graphGenerators = resolveGraphGeneratorsFromCache(generatorNames);

  if (isPreviewWorkerLoggingEnabled() && importNames.length > 0) {
    const status = getDensityImportStatus(nodes, edges);
    previewWorkerLog("evalOptions", "density imports", status);
  }

  return {
    contentFields,
    ...(worldSeed ? { worldSeed } : {}),
    ...(externalDensityExports && Object.keys(externalDensityExports).length > 0
      ? { externalDensityExports }
      : {}),
    ...(Object.keys(graphGenerators).length > 0 ? { graphGenerators } : {}),
    ...(params.frameworkPositions && Object.keys(params.frameworkPositions).length > 0
      ? { frameworkPositions: params.frameworkPositions }
      : {}),
  };
}
