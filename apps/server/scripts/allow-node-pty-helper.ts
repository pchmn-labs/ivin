import { chmod } from "node:fs/promises"
import { join, resolve } from "node:path"

// The prebuilt helper ships without its execute bit, and the packaged app may sit where it cannot be changed.
const native =
  process.platform === "linux" ? "build/Release" : `prebuilds/${process.platform}-${process.arch}`
await chmod(join(resolve(import.meta.dirname, "../dist/node-pty"), native, "spawn-helper"), 0o755)
