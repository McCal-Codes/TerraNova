import { useEffect, useMemo, useState } from "react";
import type { Node, Edge } from "@xyflow/react";
import type { BiomeRangeEntry } from "@/stores/slices/types";
import {
  buildBiomeSelectorMap,
  biomeSelectorMapToImageData,
  type BiomeSelectorMapResult,
} from "@/utils/biomeSelectorPreview";
import { buildDensityEvalOptions } from "@/utils/buildDensityEvalOptions";
import { frameworkPositionsOf } from "@/utils/density/gamePositions";
import { useEditorStore } from "@/stores/editorStore";
import { useProjectStore } from "@/stores/projectStore";

export function useBiomeSelectorPreview(options: {
  nodes: Node[];
  edges: Edge[];
  ranges: BiomeRangeEntry[];
  defaultBiome: string;
  /** Blocks across which neighbouring biomes fade into each other; 0 draws hard borders. */
  transitionDistance?: number;
  resolution: number;
  enabled: boolean;
  debounceMs?: number;
}): {
  map: BiomeSelectorMapResult | null;
  imageData: ImageData | null;
  loading: boolean;
} {
  const { nodes, edges, ranges, defaultBiome, resolution, enabled, debounceMs = 200, transitionDistance = 0 } = options;
  const [map, setMap] = useState<BiomeSelectorMapResult | null>(null);
  const [loading, setLoading] = useState(false);

  const fingerprint = useMemo(
    () =>
      JSON.stringify({
        n: nodes.length,
        e: edges.length,
        r: ranges,
        d: defaultBiome,
        res: resolution,
      }),
    [nodes, edges, ranges, defaultBiome, resolution],
  );

  useEffect(() => {
    if (!enabled || nodes.length === 0) {
      setMap(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          // The game's regions pick biomes with an Imported density, so load what it names.
          const evalOptions = await buildDensityEvalOptions({
            nodes,
            edges,
            worldSeed: useEditorStore.getState().worldSeed,
            projectPath: useProjectStore.getState().projectPath,
            approximateCaves: false,
            // Biome tiles sit on a position list the world structure itself defines.
            frameworkPositions: frameworkPositionsOf(useEditorStore.getState().originalWrapper),
          });
          if (cancelled) return;
          setMap(buildBiomeSelectorMap(nodes, edges, ranges, { resolution, defaultBiome, evalOptions }));
        } catch {
          if (!cancelled) setMap(null);
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
    }, debounceMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fingerprint, enabled, nodes, edges, ranges, defaultBiome, resolution, debounceMs]);

  const imageData = useMemo(() => {
    if (!map) return null;
    return biomeSelectorMapToImageData(map, ranges, defaultBiome, transitionDistance);
  }, [map, ranges, defaultBiome, transitionDistance]);

  return { map, imageData, loading };
}
