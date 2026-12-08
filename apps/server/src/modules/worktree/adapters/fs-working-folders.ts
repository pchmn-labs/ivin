import { Effect, Layer } from "effect"
import { constants, existsSync } from "node:fs"
import { copyFile, mkdir, readdir, realpath, rm, stat, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { FileNotCopied, WorkingFolders } from "../usecases/working-folders.ts"

export const layerFsWorkingFolders = Layer.succeed(WorkingFolders)({
  exists: (path) => Effect.sync(() => existsSync(path)),
  realFolder: (path) =>
    Effect.promise(async () => {
      const real = await realpath(path).catch(() => null)
      return real !== null && (await stat(real)).isDirectory() ? real : null
    }),
  entries: (path) => Effect.promise(() => readdir(path).catch(() => [])),
  write: (path, content) => Effect.promise(() => writeFile(path, content).catch(() => undefined)),
  copyKeepingExisting: (from, to) =>
    Effect.tryPromise({
      try: async () => {
        await mkdir(dirname(to), { recursive: true })
        await copyFile(from, to, constants.COPYFILE_EXCL).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "EEXIST") throw error
        })
      },
      catch: (cause) => new FileNotCopied({ path: from, cause }),
    }),
  remove: (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
})
