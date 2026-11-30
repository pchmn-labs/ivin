import { chmod } from "node:fs/promises"
import { join, resolve } from "node:path"

// The packaged app may sit where the server cannot change the helper's mode.
const native =
  process.platform === "linux" ? "build/Release" : `prebuilds/${process.platform}-${process.arch}`
await chmod(join(resolve(import.meta.dirname, "../dist/node-pty"), native, "spawn-helper"), 0o755)
