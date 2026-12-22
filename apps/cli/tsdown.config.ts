import { readFileSync } from "node:fs"
import type { PackUserConfig } from "vite-plus/pack"

// Vite's `?raw`, which the bundler lacks: the mini-app template is read as text.
const raw = {
  name: "raw",
  load(id: string) {
    if (!id.endsWith("?raw")) return null
    return `export default ${JSON.stringify(readFileSync(id.slice(0, -"?raw".length), "utf8"))}`
  },
}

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
  plugins: [raw],
} satisfies PackUserConfig
