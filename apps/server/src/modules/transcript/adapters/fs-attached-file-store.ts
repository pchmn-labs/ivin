import { randomUUID } from "node:crypto"
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs"
import { copyFile, mkdir, stat } from "node:fs/promises"
import { basename, dirname, join, relative, sep } from "node:path"
import { MAX_ATTACHED_FILE_BYTES } from "@ivin/contracts/attached-file"
import { AttachedFileRefused } from "@ivin/contracts/transcript"
import { Effect, Layer } from "effect"
import { Database } from "../../../shared/adapters/database.ts"
import { AttachedFileStore } from "../usecases/attached-file-store.ts"
import { FileFolder } from "../usecases/file-folder.ts"
import type { StoredImageSelection } from "../usecases/image-store.ts"

interface Copy {
  readonly folder: string
  readonly bytes: number
}

const sizeOf = (folder: string) =>
  readdirSync(folder, { withFileTypes: true }).reduce(
    (sum, entry) =>
      entry.isFile()
        ? sum + (statSync(join(folder, entry.name), { throwIfNoEntry: false })?.size ?? 0)
        : sum,
    0,
  )

// `<folder>/<sessionId>/<uuid>/<name>`; a copy's age is its `<uuid>` folder's mtime.
export const layerFsAttachedFileStore = Layer.effect(AttachedFileStore)(
  Effect.gen(function* () {
    const db = yield* Database
    const { path: folder } = yield* FileFolder

    const selected = ({ sentBefore, exceptSessions }: StoredImageSelection): Copy[] => {
      const copies: Copy[] = []
      for (const session of readdirSync(folder, { withFileTypes: true })) {
        if (!session.isDirectory() || exceptSessions?.includes(session.name)) continue
        const sessionFolder = join(folder, session.name)
        for (const entry of readdirSync(sessionFolder, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue
          const copyFolder = join(sessionFolder, entry.name)
          if (sentBefore !== null && statSync(copyFolder).mtimeMs >= sentBefore) continue
          copies.push({ folder: copyFolder, bytes: sizeOf(copyFolder) })
        }
      }
      return copies
    }
    const spaceOf = (copies: readonly Copy[]) => ({
      files: copies.length,
      bytes: copies.reduce((sum, copy) => sum + copy.bytes, 0),
    })

    // A crash between deleting a session's rows and its copies leaves them behind.
    // Best effort: a folder that cannot be read or removed must not keep the server from starting.
    yield* Effect.try(() => {
      mkdirSync(folder, { recursive: true })
      const known = db.prepare("SELECT 1 FROM sessions WHERE id = ?")
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        if (!entry.isDirectory() || known.get(entry.name)) continue
        try {
          rmSync(join(folder, entry.name), { recursive: true, force: true })
        } catch {
          // Tried again at the next start.
        }
      }
    }).pipe(Effect.catch((error) => Effect.logWarning("Attached files were not swept", error)))

    return {
      copy: (sessionId, sourcePath) => {
        const original = basename(sourcePath)
        const refused = (reason: "folder" | "size" | "unreadable") =>
          new AttachedFileRefused({ name: original, reason })
        return Effect.tryPromise({
          try: async () => {
            if (!/^[\w.-]+$/.test(sessionId) || sessionId === "." || sessionId === "..")
              throw refused("unreadable")
            const info = await stat(sourcePath).catch(() => {
              throw refused("unreadable")
            })
            if (info.isDirectory()) throw refused("folder")
            if (!info.isFile()) throw refused("unreadable")
            if (info.size > MAX_ATTACHED_FILE_BYTES) throw refused("size")
            // The block's parser relies on a name with no `<` or line break.
            const name = original.replace(/[<\n\r/\\]/g, "_")
            const copyFolder = join(folder, sessionId, randomUUID())
            const path = join(copyFolder, name)
            try {
              await mkdir(copyFolder, { recursive: true })
              await copyFile(sourcePath, path)
              // The source may have grown since it was checked: the copy is what the agent reads.
              const { size } = await stat(path)
              if (size > MAX_ATTACHED_FILE_BYTES) throw refused("size")
              return { path, bytes: size }
            } catch (error) {
              rmSync(copyFolder, { recursive: true, force: true })
              throw error
            }
          },
          catch: (error) => (error instanceof AttachedFileRefused ? error : refused("unreadable")),
        })
      },
      space: (selection) => Effect.sync(() => spaceOf(selected(selection))),
      remove: (selection) =>
        Effect.sync(() => {
          const copies = selected(selection)
          for (const copy of copies) rmSync(copy.folder, { recursive: true, force: true })
          return spaceOf(copies)
        }),
      removeSession: (sessionId) =>
        Effect.sync(() => rmSync(join(folder, sessionId), { recursive: true, force: true })),
      discard: (path) =>
        Effect.sync(() => {
          const copyFolder = dirname(path)
          // Only a copy's own `<session>/<uuid>` folder, never more of the tree.
          if (relative(folder, copyFolder).split(sep).length !== 2) return
          rmSync(copyFolder, { recursive: true, force: true })
        }),
    }
  }),
)
