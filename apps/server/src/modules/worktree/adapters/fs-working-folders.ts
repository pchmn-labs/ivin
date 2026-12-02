import { Effect, Layer } from "effect"
import { existsSync } from "node:fs"
import { readdir, realpath, rm, stat, writeFile } from "node:fs/promises"
import { WorkingFolders } from "../usecases/working-folders.ts"

export const layerFsWorkingFolders = Layer.succeed(WorkingFolders)({
  exists: (path) => Effect.sync(() => existsSync(path)),
  realFolder: (path) =>
    Effect.promise(async () => {
      const real = await realpath(path).catch(() => null)
      return real !== null && (await stat(real)).isDirectory() ? real : null
    }),
  entries: (path) => Effect.promise(() => readdir(path).catch(() => [])),
  write: (path, content) => Effect.promise(() => writeFile(path, content).catch(() => undefined)),
  remove: (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
})
