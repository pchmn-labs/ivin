import { chmod } from "node:fs/promises"
import { join, resolve } from "node:path"

// Only macOS spawns through a helper. The packaged app may sit where the server cannot change its mode.
if (process.platform === "darwin") {
  await chmod(
    join(
      resolve(import.meta.dirname, "../dist/node-pty"),
      `prebuilds/${process.platform}-${process.arch}`,
      "spawn-helper",
    ),
    0o755,
  )
}
