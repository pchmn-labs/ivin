import type { PackUserConfig } from "vite-plus/pack"

export default {
  entry: { ivin: "src/main.ts" },
  format: "esm",
  platform: "node",
  target: "node24",
  // Unmangled, so a stack trace in a log still names its functions.
  minify: { mangle: false },
  outDir: "dist",
  clean: true,
  fixedExtension: false,
  deps: { alwaysBundle: [/^effect/, /^@ivin\//], onlyBundle: false },
} satisfies PackUserConfig
