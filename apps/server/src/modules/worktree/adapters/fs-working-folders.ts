import { Effect, Layer } from "effect"
import { constants, existsSync } from "node:fs"
import { copyFile, lstat, mkdir, readdir, realpath, rm, stat, writeFile } from "node:fs/promises"
import { dirname, join, relative } from "node:path"
import {
  FileNotCopied,
  FolderNotRead,
  FolderNotRemoved,
  WorkingFolders,
} from "../usecases/working-folders.ts"

const STAT_BATCH = 64

export const layerFsWorkingFolders = Layer.succeed(WorkingFolders)({
  exists: (path) => Effect.sync(() => existsSync(path)),
  realFolder: (path) =>
    Effect.promise(async () => {
      const real = await realpath(path).catch(() => null)
      return real !== null && (await stat(real)).isDirectory() ? real : null
    }),
  entries: (path) => Effect.promise(() => readdir(path).catch(() => [])),
  filesOutside: (path, skipped) =>
    Effect.tryPromise({
      try: async () => {
        const files: string[] = []
        for (const entry of await readdir(path, { withFileTypes: true })) {
          if (skipped.has(entry.name)) continue
          if (!entry.isDirectory()) {
            files.push(entry.name)
            continue
          }
          const inside = await readdir(join(path, entry.name), {
            recursive: true,
            withFileTypes: true,
          })
          for (const file of inside)
            if (!file.isDirectory()) files.push(relative(path, join(file.parentPath, file.name)))
        }
        return files
      },
      catch: (cause) => new FolderNotRead({ path, cause }),
    }),
  changeTimes: (folder, files) =>
    Effect.promise(async () => {
      const times: (number | null)[] = []
      for (let start = 0; start < files.length; start += STAT_BATCH) {
        const batch = files.slice(start, start + STAT_BATCH)
        const read = await Promise.all(
          batch.map((file) =>
            lstat(join(folder, file)).then(
              (stats) => Math.round(stats.mtimeMs),
              // A deleted file is an uncommitted change with no time of its own.
              () => null,
            ),
          ),
        )
        times.push(...read)
      }
      return times
    }),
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
  remove: (path) =>
    Effect.tryPromise({
      try: () => rm(path, { recursive: true, force: true }),
      catch: (cause) => new FolderNotRemoved({ path, cause }),
    }),
})
