import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { lazyDeps } from "../lazy-deps.ts";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  root: path("."),
  cacheDir: path("../node_modules/.vite-prototype"),
  plugins: [react()],
  optimizeDeps: { include: lazyDeps },
  // Not 5173, which `pnpm dev` needs; Vite takes the next free port.
  server: { port: 5190, fs: { allow: [path("../../..")] } },
});
