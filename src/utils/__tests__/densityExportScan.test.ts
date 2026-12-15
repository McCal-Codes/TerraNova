import { beforeEach, describe, expect, it, vi } from "vitest";

const files: Record<string, unknown> = {
  "/pack/Server/HytaleGenerator/Density/Maps/Map_Default.json": {
    Type: "Exported",
    ExportAs: "Biome-Map",
    Input: { Type: "Constant", Value: 0.25, ExportAs: "Nested-Map" },
  },
  "/pack/Server/HytaleGenerator/Density/Direct.json": { Type: "Constant", Value: 0.5 },
};
const readAssetFile = vi.fn(async (path: string) => files[path]);

vi.mock("@/utils/ipc", () => ({
  getHytaleAssetCacheRoot: async () => {
    throw new Error("no cache");
  },
  pathExists: async (path: string) => path in files || path === "/pack/Server/HytaleGenerator/Density",
  readAssetFile: (path: string) => readAssetFile(path),
  listDirectory: async (path: string) =>
    path.endsWith("/Density")
      ? [
          { name: "Maps", path: `${path}/Maps`, is_dir: true },
          { name: "Direct.json", path: `${path}/Direct.json`, is_dir: false },
        ]
      : [{ name: "Map_Default.json", path: `${path}/Map_Default.json`, is_dir: false }],
}));

describe("density exports found by ExportAs name", () => {
  beforeEach(async () => {
    const { clearRuntimeDensityExportCache } = await import("@/utils/densityExportRegistry");
    clearRuntimeDensityExportCache();
    readAssetFile.mockClear();
  });

  it("finds an export in a file with another name, in a subfolder", async () => {
    const { ensureDensityExportsLoaded, resolveDensityExportsFromCache } = await import("@/utils/densityExportRegistry");
    await ensureDensityExportsLoaded(["Biome-Map", "Nested-Map"], "/pack");
    const exports = resolveDensityExportsFromCache(["Biome-Map", "Nested-Map"]);
    expect(exports["Biome-Map"]?.nodes.length).toBeGreaterThan(0);
    expect(exports["Nested-Map"]?.nodes.length).toBeGreaterThan(0);
  });

  it("still prefers a file named after the export and reads the folder only once", async () => {
    const { ensureDensityExportsLoaded, resolveDensityExportsFromCache } = await import("@/utils/densityExportRegistry");
    await ensureDensityExportsLoaded(["Direct"], "/pack");
    expect(readAssetFile).toHaveBeenCalledTimes(1);
    await ensureDensityExportsLoaded(["Biome-Map"], "/pack");
    await ensureDensityExportsLoaded(["Missing-One"], "/pack");
    await ensureDensityExportsLoaded(["Missing-Two"], "/pack");
    // One direct read, then one scan of the two files.
    expect(readAssetFile).toHaveBeenCalledTimes(3);
    expect(resolveDensityExportsFromCache(["Missing-One"])).toEqual({});
  });
});

describe("nested imports", () => {
  it("loads what a loaded export imports", async () => {
    files["/pack/Server/HytaleGenerator/Density/Outer.json"] = {
      Type: "Sum",
      Inputs: [{ Type: "Imported", Name: "Biome-Map" }, { Type: "Constant", Value: 1 }],
    };
    const { clearRuntimeDensityExportCache } = await import("@/utils/densityExportRegistry");
    clearRuntimeDensityExportCache();
    const { buildDensityEvalOptions } = await import("@/utils/buildDensityEvalOptions");
    const { jsonToGraph } = await import("@/utils/jsonToGraph");
    const { createEvaluationContext } = await import("@/utils/densityEvaluator");
    const graph = jsonToGraph({ Type: "Imported", Name: "Outer" }, 0, 0, "root");
    const options = await buildDensityEvalOptions({
      nodes: graph.nodes,
      edges: graph.edges,
      projectPath: "/pack",
      approximateCaves: false,
    });
    expect(Object.keys(options.externalDensityExports ?? {}).sort()).toEqual(["Biome-Map", "Outer"]);
    const ctx = createEvaluationContext(graph.nodes, graph.edges, undefined, options)!;
    expect(ctx.evaluate(ctx.rootId, 0, 0, 0)).toBeCloseTo(1.25, 6);
  });
});
