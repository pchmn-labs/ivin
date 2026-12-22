import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  ErrorMessage,
  useCallMethod,
  type CompletionFilter,
  type CompletionSourceProps,
  type GithubReferenceStatus,
  type MessageFieldCompletion,
} from "@ivin/plugin-api/ui"
import {
  failureText,
  matchReferences,
  readListing,
  readStates,
  referenceLabels,
  referenceLook,
  repositoryReference,
  repositoryName,
  repositoriesSummary,
  stateCount,
  type Listing,
  type Reference,
  type ReferenceState,
} from "../rules/references.ts"
import { referencePills } from "../rules/reference-pills.ts"
import { statusesByKey, withStatuses } from "../rules/reference-statuses.ts"

const STATE_OPTIONS: ReadonlyArray<{ id: ReferenceState; label: string }> = [
  { id: "open", label: "Open" },
  { id: "closed", label: "Closed" },
  { id: "merged", label: "Merged" },
]

// Shared by every composer until the app quits.
let chosenStates: ReadonlyArray<ReferenceState> = ["open"]
let hiddenRepositories: ReadonlyMap<string, ReadonlyArray<string>> = new Map()
const listeners = new Set<() => void>()
const changed = () => {
  for (const listener of listeners) listener()
}
const chooseStates = (states: ReadonlyArray<ReferenceState>) => {
  chosenStates = states
  changed()
}
const hideRepositories = (folders: string, hidden: ReadonlyArray<string>) => {
  hiddenRepositories = new Map(hiddenRepositories).set(folders, hidden)
  changed()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const NONE: ReadonlyArray<string> = []

const updatedAt = (reference: Reference) => {
  const at = Date.parse(reference.updatedAt)
  return Number.isNaN(at) ? undefined : { epochMilliseconds: at }
}

export function useReferenceCompletion({
  sessionId,
  repositoryFolders,
}: CompletionSourceProps): MessageFieldCompletion | undefined {
  const call = useCallMethod()
  // The host returns a new `call` on each render; the effect must not fire again for it.
  const latestCall = useRef(call)
  useEffect(() => {
    latestCall.current = call
  })
  const folders = repositoryFolders.join("\0")
  const states = useSyncExternalStore(subscribe, () => chosenStates)
  const hidden = useSyncExternalStore(subscribe, () => hiddenRepositories.get(folders) ?? NONE)
  const [listing, setListing] = useState<Listing>({ kind: "loading" })
  const [asked, setAsked] = useState(0)
  // Kept across a re-read of the list, so that its pills do not blink out while they are read again.
  const lastStatuses = useRef<{
    folders: string
    byKey: ReadonlyMap<string, GithubReferenceStatus>
  }>({ folders, byKey: new Map() })

  useEffect(() => {
    let current = true
    const args = { sessionId, repositoryFolders: [...repositoryFolders] }
    void latestCall.current("github.references", args).then((result) => {
      if (!current) return
      const read: Listing =
        "failure" in result
          ? { kind: "failed", failures: [{ name: "", message: result.failure }] }
          : readListing(result.value)
      if (lastStatuses.current.folders !== folders) {
        lastStatuses.current = { folders, byKey: new Map() }
      }
      setListing(
        read.kind === "listed"
          ? { ...read, items: withStatuses(read.items, lastStatuses.current.byKey) }
          : read,
      )
      if (read.kind !== "listed") return
      void latestCall.current("github.referenceStatuses", args).then((statuses) => {
        if (!current || "failure" in statuses) return
        const byKey = statusesByKey(statuses.value)
        lastStatuses.current = { folders, byKey }
        setListing((shown) =>
          shown.kind === "listed" ? { ...shown, items: withStatuses(shown.items, byKey) } : shown,
        )
      })
    })
    return () => {
      current = false
    }
  }, [sessionId, repositoryFolders, asked])

  // Until the server answers, a folder with no GitHub repository must not flash a sheet.
  if (listing.kind === "none" || listing.kind === "loading") return undefined
  const retry = () => setAsked((n) => n + 1)
  const repositories = listing.kind === "listed" ? listing.repositories : []
  // Folders whose repository failed or is not on GitHub still make a bare `#12` ambiguous.
  const spansSeveral = repositoryFolders.length > 1
  const several = repositories.length > 1
  const shownIn = (reference: Reference) =>
    reference.repository === undefined || !hidden.includes(reference.repository)

  const stateFilter: CompletionFilter = {
    label: "Statuses",
    options: STATE_OPTIONS,
    selected: states,
    onChange: (selected) => chooseStates(readStates(selected)),
    ...(listing.kind === "listed" && {
      count: (option, query) =>
        stateCount(matchReferences(listing.items.filter(shownIn), query), option, listing.cut),
    }),
  }
  const repositoryFilter: CompletionFilter | null =
    listing.kind === "listed" && several
      ? {
          label: "Repositories",
          menu: repositoriesSummary(repositories, hidden),
          options: repositories.map((id) => ({ id, label: repositoryName(id) })),
          selected: repositories.filter((repository) => !hidden.includes(repository)),
          onChange: (selected) =>
            hideRepositories(
              folders,
              repositories.filter((repository) => !selected.includes(repository)),
            ),
          count: (option, query) =>
            String(
              matchReferences(listing.items, query).filter(
                (reference) => reference.repository === option && states.includes(reference.state),
              ).length,
            ),
        }
      : null

  const failures = "failures" in listing ? listing.failures : []
  const failed =
    failures.length === 0 ? null : (
      <ErrorMessage message={failureText(failures, spansSeveral)} onRetry={retry} />
    )

  return {
    trigger: "#",
    title: "Issues and pull requests",
    onOpen: retry,
    filters: repositoryFilter === null ? [stateFilter] : [stateFilter, repositoryFilter],
    items: (typed) => {
      if (listing.kind !== "listed") return []
      return matchReferences(listing.items, typed)
        .filter((reference) => states.includes(reference.state) && shownIn(reference))
        .map((reference) => {
          const label = String(reference.number)
          const at = updatedAt(reference)
          return {
            id: `${reference.repository ?? ""}-${reference.kind}-${label}`,
            label,
            ...(spansSeveral && {
              replacement: repositoryReference(reference),
              note: repositoryName(reference.repository ?? ""),
            }),
            icon: referenceLook(reference),
            title: reference.title,
            pills: referencePills(reference),
            labels: referenceLabels(reference, typed),
            ...(at !== undefined && { updatedAt: at }),
            ...(/^\d+$/.test(typed) && {
              match: Array.from({ length: typed.length }, (_, i) => i),
            }),
          }
        })
    },
    ...(listing.kind === "failed" && { message: failed }),
    ...(listing.kind === "listed" && failed !== null && { footer: failed }),
    empty: (typed) =>
      states.length === 0
        ? "Turn on a status to list issues and pull requests."
        : several && hidden.length === repositories.length
          ? "Turn on a repository to list issues and pull requests."
          : `No issue or pull request matches “#${typed}”. Enter sends the message as typed.`,
  }
}
