import { Effect } from "effect"
import { isWorkspaceFile } from "../rules/workspace-file.ts"
import { ProjectStore } from "./project-store.ts"
import { ProjectTrust } from "./project-trust.ts"

// A workspace is trusted when each of its project folders is.
export const projectTrusted = (path: string) =>
  Effect.gen(function* () {
    const trust = yield* ProjectTrust
    if (!isWorkspaceFile(path)) return yield* trust.isTrusted(path)
    const folders = (yield* (yield* ProjectStore).folders(path)) ?? []
    for (const folder of folders) if (!(yield* trust.isTrusted(folder))) return false
    return folders.length > 0
  })
