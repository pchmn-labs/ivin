import { playwright } from "@vitest/browser-playwright"
import { configDefaults, defineConfig } from "vitest/config"
import { lazyDeps } from "./lazy-deps.ts"
import { openPrototype } from "./open-prototype.ts"
import { parkPointer } from "./park-pointer.ts"
import { waitForTestFrame } from "./wait-for-test-frame.ts"

export default defineConfig({
  // vitest-browser-react imports react-dom/client; found mid-run, it reloads the page and fails a file.
  optimizeDeps: { include: [...lazyDeps, "react-dom/client"] },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  oxc: { jsx: { runtime: "automatic", development: false } },
  test: {
    name: "ui-browser",
    testTimeout: 5000,
    // On the 4-core CI runner, 3 pages at once starve each other past the timeout while the app mounts.
    maxWorkers: process.env.CI ? 2 : undefined,
    setupFiles: [
      // First: it replaces what React reads as it loads.
      ...(process.env.IVIN_SLOW_REACT ? ["./src/core/test-slow-react.ts"] : []),
      "./src/core/test-speedups.ts",
      "./src/core/test-render.tsx",
      "./src/core/test-frame-setup.ts",
      "../kit/src/theme/tokens.css",
      "../kit/src/theme/lit-edge.css",
      "../kit/src/theme/base.css",
    ],
    include: [
      "src/**/*.test.tsx",
      "prototype-starter/*.test.tsx",
      "../kit/src/**/*.test.tsx",
      "../../plugins/**/*.test.tsx",
    ],
    exclude: [...configDefaults.exclude, "src/**/*.perf.test.tsx"],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
      commands: { waitForTestFrame, parkPointer, openPrototype },
    },
  },
})
