import { EntryNotChanged, PathOutsideWorkingFolder } from "@ivin/contracts/file"
import { entryNameProblem } from "@ivin/plugin-api/file-name"
import { Effect } from "effect"
import { isInsideGitFolder, isWithin, relativeNames } from "../../../shared/rules/folder-path.ts"
import { sessionIn } from "./session-in.ts"
import type { EntryUnchanged } from "./file-entries.ts"
import { FolderReader } from "./folder-reader.ts"
import { folderOfNames } from "./repositories.ts"

// The absolute path of the entry `path` names, its folder's symlinks resolved but not its own, so a
// symlink is the entry and never its target. The working folder itself is refused.
export const resolveEntry = (sessionId: string, path: string, folder?: string) =>
  Effect.gen(function* () {
    const session = yield* sessionIn(sessionId, folder)
    const relative = relativeNames(path)
    if (relative === null || relative.length === 0)
      return yield* new PathOutsideWorkingFolder({ sessionId, path })
    const resolved = yield* folderOfNames(session, relative)
    if (resolved === null) return yield* new EntryNotChanged({ sessionId, path, reason: "missing" })
    const { root, names } = resolved
    const name = names.at(-1)
    if (name === undefined) return yield* new PathOutsideWorkingFolder({ sessionId, path })
    if (entryNameProblem(name) !== null)
      return yield* new EntryNotChanged({ sessionId, path, reason: "invalid_name" })
    const parent = yield* (yield* FolderReader).realPath([root, ...names.slice(0, -1)].join("/"))
    if (parent === null) return yield* new EntryNotChanged({ sessionId, path, reason: "missing" })
    if (!isWithin(root, parent)) return yield* new PathOutsideWorkingFolder({ sessionId, path })
    const entry = `${parent}/${name}`
    if (isInsideGitFolder(root, entry))
      return yield* new EntryNotChanged({ sessionId, path, reason: "unwritable" })
    return { entry }
  })

export const entryRefused = (sessionId: string, path: string) => (error: EntryUnchanged) =>
  new EntryNotChanged({ sessionId, path, reason: error.reason })

// Both ends of a move or a copy; a folder never goes inside itself.
export const resolveTransfer = (sessionId: string, from: string, to: string, folder?: string) =>
  Effect.gen(function* () {
    const source = (yield* resolveEntry(sessionId, from, folder)).entry
    const target = (yield* resolveEntry(sessionId, to, folder)).entry
    if (isWithin(source, target) && target !== source)
      return yield* new EntryNotChanged({ sessionId, path: to, reason: "into_itself" })
    return { source, target }
  })
