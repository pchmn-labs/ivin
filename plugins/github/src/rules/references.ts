import { isRecord } from "./is-record.ts"

export type ReferenceState = "open" | "closed" | "merged"
export type ReferenceKind = "issue" | "pr"

export interface Reference {
  readonly number: number
  readonly title: string
  readonly kind: ReferenceKind
  readonly state: ReferenceState
  readonly updatedAt: string
}

export const REFERENCE_STATES: ReadonlyArray<ReferenceState> = ["open", "closed", "merged"]
export const REFERENCE_FIELDS = "number,title,state,updatedAt"

export const readStates = (value: unknown): ReadonlyArray<ReferenceState> =>
  Array.isArray(value) ? REFERENCE_STATES.filter((state) => value.includes(state)) : []

// The `--state` of `gh issue list` or `gh pr list` that holds every asked state; null asks nothing.
export const ghState = (
  kind: ReferenceKind,
  states: ReadonlyArray<ReferenceState>,
): "open" | "closed" | "all" | null => {
  const open = states.includes("open")
  // `gh pr list --state closed` lists the merged pull requests too.
  const closed = states.includes("closed") || (kind === "pr" && states.includes("merged"))
  if (open && closed) return "all"
  if (open) return "open"
  return closed ? "closed" : null
}

export const readReferences = (output: string, kind: ReferenceKind): ReadonlyArray<Reference> => {
  const parsed: unknown = JSON.parse(output)
  if (!Array.isArray(parsed)) return []
  return parsed.flatMap((entry: unknown): ReadonlyArray<Reference> => {
    if (!isRecord(entry) || typeof entry.number !== "number" || typeof entry.title !== "string") {
      return []
    }
    const state = typeof entry.state === "string" ? entry.state.toLowerCase() : ""
    if (state !== "open" && state !== "closed" && state !== "merged") return []
    const updatedAt = typeof entry.updatedAt === "string" ? entry.updatedAt : ""
    return [{ number: entry.number, title: entry.title, kind, state, updatedAt }]
  })
}

export const byRecentUpdate = (references: ReadonlyArray<Reference>): ReadonlyArray<Reference> =>
  [...references].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.number - a.number)

// Digits match the start of the number; other letters match every word of the title.
export const matchReferences = (
  references: ReadonlyArray<Reference>,
  query: string,
): ReadonlyArray<Reference> => {
  const trimmed = query.trim().toLowerCase()
  if (trimmed === "") return references
  if (/^\d+$/.test(trimmed)) {
    return references.filter((reference) => String(reference.number).startsWith(trimmed))
  }
  const words = trimmed.split(/\s+/)
  return references.filter((reference) => {
    const title = reference.title.toLowerCase()
    return words.every((word) => title.includes(word))
  })
}
