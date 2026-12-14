import { Atom } from "effect/reactivity"
import { rereadOnChange } from "./reread-on-change.ts"

const family = Atom.family((key: string) => {
  const [sessionId = "", folder = "", picked = "{}"] = key.split("\n")
  const { "": base, ...bases } = JSON.parse(picked) as Record<string, string>
  return rereadOnChange(
    sessionId,
    folder,
    (client) =>
      client["file.listCommittedChanges"]({
        sessionId,
        ...(base !== undefined && { base }),
        ...(Object.keys(bases).length > 0 && { bases }),
      }),
    { pullRequests: true },
  )
})

export const committedChangesOf = (
  sessionId: string,
  workingFolder: string,
  bases: Readonly<Record<string, string>>,
) =>
  family(
    `${sessionId}\n${workingFolder}\n${JSON.stringify(Object.fromEntries(Object.entries(bases).sort(([a], [b]) => a.localeCompare(b))))}`,
  )
