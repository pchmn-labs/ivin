import type { CompletionLabel, IconName, Json, PrAnnotationData, Tone } from "@ivin/plugin-api/ui"
import { isRecord } from "./is-record.ts"
import { checksOf, mergeOf, reviewOf } from "./pr-status.ts"

export type ReferenceState = "open" | "closed" | "merged"
export type ReferenceKind = "issue" | "pr"

export interface Reference {
  readonly number: number
  readonly title: string
  readonly kind: ReferenceKind
  readonly state: ReferenceState
  // A closed issue GitHub marks "not planned", rather than completed.
  readonly notPlanned: boolean
  readonly draft: boolean
  readonly updatedAt: string
  readonly labels: ReadonlyArray<{ readonly name: string; readonly color: string }>
  // An open pull request's status, as the session card shows it.
  readonly checks?: PrAnnotationData["checks"]
  readonly checkCounts?: PrAnnotationData["checkCounts"]
  readonly review?: PrAnnotationData["review"]
  readonly merge?: PrAnnotationData["merge"]
}

export const REFERENCE_STATES: ReadonlyArray<ReferenceState> = ["open", "closed", "merged"]
export const referenceFields = (kind: ReferenceKind, state: "open" | "closed") => {
  if (kind === "issue") return "number,title,state,stateReason,updatedAt,labels"
  const fields = "number,title,state,isDraft,updatedAt,labels"
  return state === "open"
    ? `${fields},statusCheckRollup,reviewDecision,mergeable,mergeStateStatus`
    : fields
}

export const readStates = (value: unknown): ReadonlyArray<ReferenceState> =>
  Array.isArray(value) ? REFERENCE_STATES.filter((state) => value.includes(state)) : []

export const REFERENCES_LIMIT = 100

// `gh pr list --state closed` lists the merged pull requests too.
export const REFERENCE_LISTS = [
  { kind: "issue", state: "open" },
  { kind: "issue", state: "closed" },
  { kind: "pr", state: "open" },
  { kind: "pr", state: "closed" },
] as const

// The states that may hold more than listed, because a list that feeds them reached the limit.
export const cutStates = (
  lists: ReadonlyArray<{
    readonly kind: ReferenceKind
    readonly state: "open" | "closed"
    readonly count: number
  }>,
): ReadonlyArray<ReferenceState> =>
  REFERENCE_STATES.filter((state) =>
    lists.some(
      (list) =>
        list.count >= REFERENCES_LIMIT &&
        (list.state === state ||
          (list.state === "closed" && list.kind === "pr" && state === "merged")),
    ),
  )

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
    const notPlanned = state === "closed" && entry.stateReason === "NOT_PLANNED"
    const status =
      kind === "pr" && state === "open"
        ? {
            ...checksOf(entry.statusCheckRollup),
            review: reviewOf(entry.reviewDecision),
            merge: mergeOf(entry.mergeable, entry.mergeStateStatus, undefined),
          }
        : {}
    return [
      {
        number: entry.number,
        title: entry.title,
        kind,
        state,
        notPlanned,
        draft: entry.isDraft === true,
        updatedAt,
        labels: labelsOf(entry.labels),
        ...Object.fromEntries(Object.entries(status).filter(([, value]) => value !== undefined)),
      },
    ]
  })
}

// Written out, since the optional fields keep a `Reference` from matching `Json`.
export const referenceJson = ({ labels, checkCounts, ...reference }: Reference): Json => {
  const json: Record<string, Json> = {}
  for (const [key, value] of Object.entries(reference)) if (value !== undefined) json[key] = value
  json.labels = labels.map((label) => ({ ...label }))
  if (checkCounts !== undefined) json.checkCounts = { ...checkCounts }
  return json
}

const labelsOf = (value: unknown): Reference["labels"] =>
  Array.isArray(value)
    ? value.flatMap((label: unknown) =>
        isRecord(label) && typeof label.name === "string"
          ? [{ name: label.name, color: typeof label.color === "string" ? label.color : "" }]
          : [],
      )
    : []

export const byRecentUpdate = (references: ReadonlyArray<Reference>): ReadonlyArray<Reference> =>
  [...references].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.number - a.number)

// Digits match the start of the number; each other word matches the title or a label.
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
    return words.every(
      (word) =>
        title.includes(word) ||
        reference.labels.some((label) => label.name.toLowerCase().includes(word)),
    )
  })
}

// A label the letters match comes first, with them highlighted, so a cut line still shows why it is listed.
export const referenceLabels = (
  reference: Reference,
  query: string,
): ReadonlyArray<CompletionLabel> => {
  const words = /^\d*$/.test(query.trim()) ? [] : query.trim().toLowerCase().split(/\s+/)
  const labels = reference.labels.map((label): CompletionLabel => {
    const name = label.name.toLowerCase()
    const word = words.find((candidate) => name.includes(candidate))
    const at = word === undefined ? -1 : name.indexOf(word)
    return {
      name: label.name,
      ...(/^[0-9a-f]{6}$/i.test(label.color) && { color: `#${label.color}` }),
      ...(word !== undefined && { match: Array.from(word, (_, i) => at + i) }),
    }
  })
  return [
    ...labels.filter((label) => label.match !== undefined),
    ...labels.filter((label) => label.match === undefined),
  ]
}

export const referenceLook = (
  reference: Reference,
): { readonly name: IconName; readonly tone: Tone } => {
  if (reference.notPlanned) return { name: "issue-not-planned", tone: "muted" }
  switch (reference.state) {
    case "open":
      if (reference.kind === "issue") return { name: "issue-open", tone: "hue-0" }
      return reference.draft
        ? { name: "git-pull-request-draft", tone: "muted" }
        : { name: "git-pull-request", tone: "hue-0" }
    case "merged":
      return { name: "git-merge", tone: "hue-3" }
    case "closed":
      return reference.kind === "issue"
        ? { name: "circle-check", tone: "hue-3" }
        : { name: "git-pull-request-closed", tone: "hue-4" }
  }
}

// "100+" when a list feeding the state reached the limit, so more may match than were listed.
export const stateCount = (
  matched: ReadonlyArray<Reference>,
  state: string,
  cut: ReadonlyArray<ReferenceState>,
): string => {
  const count = matched.filter((reference) => reference.state === state).length
  return cut.some((cutState) => cutState === state) ? `${count}+` : String(count)
}

export type Listing =
  | { readonly kind: "loading" }
  | { readonly kind: "none" }
  | {
      readonly kind: "listed"
      readonly items: ReadonlyArray<Reference>
      readonly cut: ReadonlyArray<ReferenceState>
    }
  | { readonly kind: "failed"; readonly message: string }

export const readListing = (value: unknown): Listing => {
  if (!isRecord(value) || value.repository !== true) return { kind: "none" }
  if (typeof value.error === "string") return { kind: "failed", message: value.error }
  return {
    kind: "listed",
    items: Array.isArray(value.items) ? (value.items as ReadonlyArray<Reference>) : [],
    cut: readStates(value.cut),
  }
}
