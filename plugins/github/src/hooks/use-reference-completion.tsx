import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  ErrorMessage,
  useRunServerCommand,
  type CompletionSourceProps,
  type MessageFieldCompletion,
} from "@ivin/plugin-api/ui"
import {
  matchReferences,
  readListing,
  readStates,
  referenceLabels,
  referenceLook,
  stateCount,
  type Listing,
  type Reference,
  type ReferenceState,
} from "../rules/references.ts"
import { referencePills } from "../rules/reference-pills.ts"

const STATE_OPTIONS: ReadonlyArray<{ id: ReferenceState; label: string }> = [
  { id: "open", label: "Open" },
  { id: "closed", label: "Closed" },
  { id: "merged", label: "Merged" },
]

// Shared by every composer until the app quits.
let chosenStates: ReadonlyArray<ReferenceState> = ["open"]
const listeners = new Set<() => void>()
const chooseStates = (states: ReadonlyArray<ReferenceState>) => {
  chosenStates = states
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const updatedAt = (reference: Reference) => {
  const at = Date.parse(reference.updatedAt)
  return Number.isNaN(at) ? undefined : { epochMilliseconds: at }
}

export function useReferenceCompletion({
  sessionId,
}: CompletionSourceProps): MessageFieldCompletion | undefined {
  const run = useRunServerCommand()
  // The host returns a new `run` on each render; the effect must not fire again for it.
  const latestRun = useRef(run)
  useEffect(() => {
    latestRun.current = run
  })
  const states = useSyncExternalStore(subscribe, () => chosenStates)
  const [listing, setListing] = useState<Listing>({ kind: "loading" })
  const [asked, setAsked] = useState(0)

  useEffect(() => {
    let current = true
    void latestRun.current("github.references", { sessionId }).then((result) => {
      if (!current) return
      setListing(
        "failure" in result
          ? { kind: "failed", message: result.failure }
          : readListing(result.value),
      )
    })
    return () => {
      current = false
    }
  }, [sessionId, asked])

  // Until the server answers, a folder with no GitHub repository must not flash a sheet.
  if (listing.kind === "none" || listing.kind === "loading") return undefined
  return {
    trigger: "#",
    title: "Issues and pull requests",
    onOpen: () => setAsked((n) => n + 1),
    filter: {
      label: "Statuses",
      options: STATE_OPTIONS,
      selected: states,
      onChange: (selected) => chooseStates(readStates(selected)),
      ...(listing.kind === "listed" && {
        count: (option, query) =>
          stateCount(matchReferences(listing.items, query), option, listing.cut),
      }),
    },
    items: (typed) => {
      if (listing.kind !== "listed") return []
      return matchReferences(listing.items, typed)
        .filter((reference) => states.includes(reference.state))
        .map((reference) => {
          const label = String(reference.number)
          const at = updatedAt(reference)
          return {
            id: `${reference.kind}-${label}`,
            label,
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
    ...(listing.kind === "failed" && {
      message: <ErrorMessage message={listing.message} onRetry={() => setAsked((n) => n + 1)} />,
    }),
    empty: (typed) =>
      states.length === 0
        ? "Turn on a status to list issues and pull requests."
        : `No issue or pull request matches “#${typed}”. Enter sends the message as typed.`,
  }
}
