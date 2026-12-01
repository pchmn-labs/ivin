import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  ErrorMessage,
  Icon,
  Stack,
  Text,
  useRunServerCommand,
  type CompletionSourceProps,
  type MessageFieldCompletion,
} from "@ivin/plugin-api/ui"
import {
  matchReferences,
  readStates,
  referenceLook,
  stateCount,
  type Reference,
  type ReferenceState,
} from "../rules/references.ts"
import { isRecord } from "../rules/is-record.ts"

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

type Listing =
  | { readonly kind: "loading" }
  | { readonly kind: "none" }
  | {
      readonly kind: "listed"
      readonly items: ReadonlyArray<Reference>
      readonly cut: ReadonlyArray<ReferenceState>
    }
  | { readonly kind: "failed"; readonly message: string }

const readListing = (value: unknown): Listing => {
  if (!isRecord(value) || value.repository !== true) return { kind: "none" }
  if (typeof value.error === "string") return { kind: "failed", message: value.error }
  return {
    kind: "listed",
    items: Array.isArray(value.items) ? (value.items as ReadonlyArray<Reference>) : [],
    cut: readStates(value.cut),
  }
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

  if (listing.kind === "none") return undefined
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
          return {
            id: `${reference.kind}-${label}`,
            label,
            icon: referenceLook(reference),
            title: reference.title,
            note: reference.kind === "issue" ? "Issue" : "PR",
            ...(/^\d+$/.test(typed) && {
              match: Array.from({ length: typed.length }, (_, i) => i),
            }),
          }
        })
    },
    ...(listing.kind === "loading" && {
      message: (
        <Stack direction="row" align="center" gap={2}>
          <Icon name="loader" size={14} />
          <Text size="sm" tone="muted">
            Listing issues and pull requests…
          </Text>
        </Stack>
      ),
    }),
    ...(listing.kind === "failed" && {
      message: <ErrorMessage message={listing.message} onRetry={() => setAsked((n) => n + 1)} />,
    }),
    empty: (typed) =>
      states.length === 0
        ? "Turn on a status to list issues and pull requests."
        : `No issue or pull request matches “#${typed}”. Enter sends the message as typed.`,
  }
}
