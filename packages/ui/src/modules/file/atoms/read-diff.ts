import { Atom } from "effect/reactivity"
import type { DiffKind } from "../rules/diff-reading.ts"
import { rereadOnChange } from "./reread-on-change.ts"

const family = Atom.family((key: string) => {
  const [kind = "", sessionId = "", folder = "", path = "", base = ""] = key.split("\n")
  return kind === "committed_diff"
    ? rereadOnChange(
        sessionId,
        folder,
        (client) =>
          client["file.readCommittedDiff"]({ sessionId, path, ...(base !== "" && { base }) }),
        { pullRequests: true },
      )
    : rereadOnChange(sessionId, folder, (client) => client["file.readDiff"]({ sessionId, path }))
})

// `base` only counts for a committed diff.
export const diffOf = (
  kind: DiffKind,
  sessionId: string,
  workingFolder: string,
  path: string,
  base: string | null = null,
) =>
  family(
    `${kind}\n${sessionId}\n${workingFolder}\n${path}\n${kind === "committed_diff" ? (base ?? "") : ""}`,
  )
