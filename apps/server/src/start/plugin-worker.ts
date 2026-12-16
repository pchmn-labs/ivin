import { enableCompileCache, flushCompileCache } from "node:module"

const folder = process.env["IVIN_COMPILE_CACHE"]
if (folder !== undefined) enableCompileCache(folder)
// Imported after the cache is on, so the bundle's own compilation is cached too.
await import("../plugin-worker.ts")
// Node writes the cache only at a normal exit, which a killed process never reaches.
if (folder !== undefined) flushCompileCache()
