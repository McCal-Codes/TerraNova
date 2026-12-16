import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    // Several tests load large modules inside the test body. That takes about
    // 3 s on an idle PC and passed the 5 s default on a busy one.
    testTimeout: 20_000,
    // scripts/ holds the dev launcher and doctor, whose decision logic is unit
    // tested the same way as app code.
    include: ["src/**/__tests__/**/*.test.{ts,tsx}", "scripts/**/__tests__/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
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
  },
});
