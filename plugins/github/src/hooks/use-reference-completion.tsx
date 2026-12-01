import { useEffect, useState, useSyncExternalStore } from "react"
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
  type Reference,
  type ReferenceState,
} from "../rules/references.ts"
import { isRecord } from "../rules/is-record.ts"

const STATE_OPTIONS = [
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
  | { readonly kind: "listed"; readonly items: ReadonlyArray<Reference> }
  | { readonly kind: "failed"; readonly message: string }

const readListing = (value: unknown): Listing => {
  if (!isRecord(value) || value.repository !== true) return { kind: "none" }
  if (typeof value.error === "string") return { kind: "failed", message: value.error }
  return { kind: "listed", items: Array.isArray(value.items) ? (value.items as Reference[]) : [] }
}

const tagOf = (reference: Reference) =>
  reference.kind === "issue"
    ? reference.state === "open"
      ? "Open issue"
      : "Closed issue"
    : reference.state === "open"
      ? "Open PR"
      : reference.state === "merged"
        ? "Merged PR"
        : "Closed PR"

export function useReferenceCompletion({
  sessionId,
}: CompletionSourceProps): MessageFieldCompletion | undefined {
  const run = useRunServerCommand()
  const states = useSyncExternalStore(subscribe, () => chosenStates)
  const [listing, setListing] = useState<Listing>({ kind: "loading" })
  const [asked, setAsked] = useState(0)
  const statesKey = states.join(",")

  useEffect(() => {
    let current = true
    setListing((previous) => (previous.kind === "listed" ? previous : { kind: "loading" }))
    void run("github.references", { sessionId, states: [...states] }).then((result) => {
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
  }, [sessionId, statesKey, asked])

  if (listing.kind === "none") return undefined
  return {
    trigger: "#",
    title: "Issues and pull requests",
    onOpen: () => setAsked((n) => n + 1),
    filter: {
      options: STATE_OPTIONS,
      selected: states,
      onChange: (selected) => chooseStates(readStates(selected)),
    },
    items: (query) =>
      listing.kind === "listed"
        ? matchReferences(listing.items, query).map((reference) => {
            const label = String(reference.number)
            return {
              id: `${reference.kind}-${label}`,
              label,
              ...(/^\d+$/.test(query) && {
                match: Array.from({ length: query.length }, (_, i) => i),
              }),
              tag: tagOf(reference),
              description: reference.title,
            }
          })
        : [],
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
    empty: (query) =>
      states.length === 0
        ? "Turn on a status to list issues and pull requests."
        : query === ""
          ? "No issue or pull request has these statuses."
          : `No issue or pull request matches “#${query}”. Enter sends the message as typed.`,
  }
}
