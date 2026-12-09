import { Atom } from "effect/reactivity"
import { rereadOnChange } from "./reread-on-change.ts"

const family = Atom.family((key: string) => {
  const [sessionId = "", folder = "", base = ""] = key.split("\n")
  return rereadOnChange(
    sessionId,
    folder,
    (client) => client["file.listCommittedChanges"]({ sessionId, ...(base !== "" && { base }) }),
    { pullRequests: true },
  )
})

export const committedChangesOf = (sessionId: string, workingFolder: string, base: string | null) =>
  family(`${sessionId}\n${workingFolder}\n${base ?? ""}`)
