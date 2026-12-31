import { configDefaults, defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          isolate: false,
          testTimeout: 1000,
          globalSetup: [
            "tools/test-setup/temp-folder-global-setup.ts",
            "tools/test-setup/cli-global-setup.ts",
          ],
          setupFiles: ["tools/test-setup/hide-real-claude.ts"],
          include: [
            "apps/*/src/**/*.test.ts",
            "packages/*/src/**/*.test.ts",
            "tools/**/*.test.ts",
            "apps/desktop/bench/**/*.test.ts",
            "plugins/**/*.test.ts",
          ],
          exclude: [...configDefaults.exclude, "**/*.stress.test.ts"],
        },
      },
      {
        test: {
          name: "node-stress",
          setupFiles: ["tools/test-setup/hide-real-claude.ts"],
          include: ["apps/*/src/**/*.stress.test.ts", "packages/*/src/**/*.stress.test.ts"],
        },
      },
      "packages/ui/vitest.browser.config.ts",
      "packages/ui/vitest.perf.config.ts",
    ],
  },
})

// Temporary: makes --changed run every test, to time the full suites in CI.
