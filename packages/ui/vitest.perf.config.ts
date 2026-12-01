import babel from "@rolldown/plugin-babel"
import react, { reactCompilerPreset } from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"
import { lazyDeps } from "./lazy-deps.ts"
import browserConfig from "./vitest.browser.config.ts"

const { setupFiles, browser } = browserConfig.test!

// Frame rates of the build the app ships: production React, memoised by the React Compiler.
export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  optimizeDeps: { include: lazyDeps },
  oxc: { jsx: { runtime: "automatic", development: false } },
  test: {
    name: "ui-perf",
    setupFiles: setupFiles!.filter((file) => file !== "./src/core/test-speedups.ts"),
    browser,
    include: ["src/**/*.perf.test.tsx"],
    // A test running beside a frame-rate test slows its frames, and is slowed by it.
    sequence: { groupOrder: 1 },
    fileParallelism: false,
  },
})
