import { cp, lstat, mkdir, rename, writeFile } from "node:fs/promises"
import { Effect, Layer } from "effect"
import { EntryUnchanged, FileEntries } from "../usecases/file-entries.ts"

const toUnchanged = (error: unknown) => {
  if (error instanceof EntryUnchanged) return error
  const code = (error as NodeJS.ErrnoException).code ?? ""
  if (code === "EEXIST" || code === "ENOTEMPTY") return new EntryUnchanged({ reason: "exists" })
  return new EntryUnchanged({
    reason: code === "ENOENT" || code === "ENOTDIR" ? "missing" : "unwritable",
  })
}

const taken = async (path: string) => {
  const found = await lstat(path).then(
    () => true,
    () => false,
  )
  if (found) throw new EntryUnchanged({ reason: "exists" })
}

const run = (attempt: () => Promise<unknown>) =>
  Effect.tryPromise({ try: attempt, catch: toUnchanged }).pipe(Effect.asVoid)

export const layerFsFileEntries = Layer.succeed(FileEntries)({
  createFile: (path) => run(() => writeFile(path, "", { flag: "wx" })),
  createFolder: (path) => run(() => mkdir(path)),
  move: (from, to) =>
    run(async () => {
      const source = await lstat(from)
      const target = await lstat(to).catch(() => null)
      // A case-insensitive disk finds `to` when only the case of the name changes.
      if (target !== null && (target.ino !== source.ino || target.dev !== source.dev))
        throw new EntryUnchanged({ reason: "exists" })
      await rename(from, to)
    }),
  copy: (from, to) =>
    run(async () => {
      await lstat(from)
      await taken(to)
      await cp(from, to, {
        recursive: true,
        errorOnExist: true,
        force: false,
        verbatimSymlinks: true,
      })
    }),
})
