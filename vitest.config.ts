import { defineConfig } from "vitest/config";
import { readdirSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "path";

/**
 * Tests run in three groups, because starting a simulated browser and a fresh
 * set of modules for every file took most of a full run:
 *
 * - dom: needs a browser. Every .tsx test, and any .ts test that says so with
 *   a `@vitest-environment jsdom` comment on its first lines.
 * - mocked: plain Node, one fresh set of modules per file, because the file
 *   replaces modules or globals (vi.mock and friends).
 * - shared: plain Node with modules loaded once per worker. Everything else.
 *
 * A new test lands in the right group by what it contains; there is no list
 * to keep up to date.
 */
const TEST_ROOTS = ["src", "scripts"];
const NEEDS_DOM = /@vitest-environment\s+jsdom/;
const REPLACES_MODULES = /\bvi\.(mock|doMock|resetModules|stubGlobal|stubEnv)\(/;

function testFilesUnder(dir: string): string[] {
  return readdirSync(path.resolve(__dirname, dir), { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : testFilesUnder(file);
    return /\/__tests__\/.*\.test\.ts$/.test(file) ? [file] : [];
  });
}

const domFiles: string[] = [];
const mockedFiles: string[] = [];
for (const file of TEST_ROOTS.flatMap(testFilesUnder)) {
  const source = readFileSync(path.resolve(__dirname, file), "utf8");
  if (NEEDS_DOM.test(source.slice(0, 400))) domFiles.push(file);
  else if (REPLACES_MODULES.test(source)) mockedFiles.push(file);
}

const allTsTests = TEST_ROOTS.map((root) => `${root}/**/__tests__/**/*.test.ts`);
const allTsxTests = TEST_ROOTS.map((root) => `${root}/**/__tests__/**/*.test.tsx`);

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    globals: true,
    // Several tests load large modules inside the test body. That takes about
    // 3 s on an idle PC and passed the 5 s default on a busy one.
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // One process serves modules to every worker. With a worker per core on a
    // big PC it falls behind, and a test that imports inside its body waits
    // 20 s for what takes 2 s. Eight workers finish the run sooner than 23.
    maxWorkers: Math.min(8, availableParallelism()),
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/test/**", "src/**/__tests__/**", "src/**/*.d.ts"],
      thresholds: {
        lines: 40,
        functions: 40,
      },
    },
    // scripts/ holds the dev launcher and doctor, whose decision logic is unit
    // tested the same way as app code.
    projects: [
      {
        extends: true,
        test: {
          name: "shared",
          environment: "node",
          isolate: false,
          include: allTsTests,
          exclude: [...domFiles, ...mockedFiles],
        },
      },
      {
        extends: true,
        // An empty include would make Vitest fall back to its default pattern.
        test: { name: "mocked", environment: "node", include: mockedFiles.length ? mockedFiles : ["no-mocked-tests"] },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          setupFiles: ["./src/test/setup.ts"],
          include: [...allTsxTests, ...domFiles],
        },
      },
    ],
  },
});
