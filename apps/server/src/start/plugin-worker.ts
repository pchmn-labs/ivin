import { enableCompileCache, flushCompileCache } from "node:module"

const folder = process.env["IVIN_COMPILE_CACHE"]
if (folder !== undefined) enableCompileCache(folder)
// Imported after the cache is on, so the bundle's own compilation is cached too.
await import("../plugin-worker.ts")
// Written now: the plugin host is killed, never exits, and Node writes the cache only at exit.
if (folder !== undefined) flushCompileCache()
