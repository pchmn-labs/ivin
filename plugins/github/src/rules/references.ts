import type { CompletionLabel, IconName, Json, PrAnnotationData, Tone } from "@ivin/plugin-api/ui"
import { isRecord } from "./is-record.ts"
import { labelColor } from "./label-color.ts"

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
  // The `owner/name` it was listed from, which the UI adds.
  readonly repository?: string
  // An open pull request's, as the session card shows it, read after the list.
  readonly status?: ReferenceStatus
}

export type ReferenceStatus = Pick<PrAnnotationData, "checks" | "checkCounts" | "review" | "merge">

export const REFERENCE_STATES: ReadonlyArray<ReferenceState> = ["open", "closed", "merged"]
export const referenceFields = (kind: ReferenceKind) =>
  kind === "issue"
    ? "number,title,state,stateReason,updatedAt,labels"
    : "number,title,state,isDraft,updatedAt,labels"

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
      },
    ]
  })
}

// Written out, since the optional fields keep a `Reference` from matching `Json`.
export const referenceJson = ({ labels, status, ...reference }: Reference): Json => ({
  ...reference,
  labels: labels.map((label) => ({ ...label })),
  ...(status !== undefined && { status: JSON.parse(JSON.stringify(status)) as Json }),
})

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
      ...labelColor(label.color),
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

export interface ListingFailure {
  // `owner/name`, or the folder's name when gh could not read its repository.
  readonly name: string
  readonly message: string
}

export type Listing =
  | { readonly kind: "loading" }
  | { readonly kind: "none" }
  | {
      readonly kind: "listed"
      readonly items: ReadonlyArray<Reference>
      readonly cut: ReadonlyArray<ReferenceState>
      // `owner/name` of each repository listed, in the project folders' order.
      readonly repositories: ReadonlyArray<string>
      readonly failures: ReadonlyArray<ListingFailure>
    }
  | { readonly kind: "failed"; readonly failures: ReadonlyArray<ListingFailure> }

export const readListing = (value: unknown): Listing => {
  const entries = isRecord(value) && Array.isArray(value.repositories) ? value.repositories : []
  const listed: Array<{ name: string; items: ReadonlyArray<Reference>; cut: unknown }> = []
  const failures: Array<ListingFailure> = []
  for (const entry of entries) {
    if (!isRecord(entry) || typeof entry.name !== "string") continue
    const name = entry.name
    if (typeof entry.error === "string") failures.push({ name, message: entry.error })
    else if (Array.isArray(entry.items)) {
      const items = entry.items as ReadonlyArray<Reference>
      listed.push({
        name,
        items: items.map((item) => ({ ...item, repository: name })),
        cut: entry.cut,
      })
    }
  }
  if (listed.length === 0)
    return failures.length === 0 ? { kind: "none" } : { kind: "failed", failures }
  return {
    kind: "listed",
    items: byRecentUpdate(listed.flatMap((repository) => repository.items)),
    cut: REFERENCE_STATES.filter((state) =>
      listed.some((repository) => readStates(repository.cut).includes(state)),
    ),
    repositories: listed.map((repository) => repository.name),
    failures,
  }
}

// `#12` alone would not say which of a session's several repositories it is in.
export const repositoryReference = (reference: Reference) =>
  `${reference.repository ?? ""}#${reference.number}`

export const repositoryName = (repository: string) => repository.slice(repository.indexOf("/") + 1)

export const repositoriesSummary = (
  repositories: ReadonlyArray<string>,
  hidden: ReadonlyArray<string>,
): string => {
  const shown = repositories.filter((repository) => !hidden.includes(repository))
  if (shown.length === repositories.length) return "All repositories"
  if (shown.length === 1) return repositoryName(shown[0]!)
  return shown.length === 0 ? "No repository" : `${shown.length} repositories`
}

// A failure names its repository once the sheet lists several, or lists others beside it.
export const failureText = (failures: ReadonlyArray<ListingFailure>, named: boolean) =>
  failures
    .map((failure) =>
      named && failure.name !== ""
        ? `${repositoryName(failure.name)}: ${failure.message}`
        : failure.message,
    )
    .join(" ")
