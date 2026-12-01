import { useState } from "react"
import {
  AllChanges,
  Chips,
  EmptyMessage,
  Stack,
  useChanges,
  useOpenView,
  type ViewProps,
} from "@ivin/plugin-api/ui"
import { FOLDER_DELETED, committedMessage } from "../rules/messages.ts"
import { ListingFailure } from "./listing-failure.tsx"

type Kind = "working" | "committed"

export function AllChangesViewOf({ sessionId, params }: ViewProps) {
  const [kind, setKind] = useState<Kind>(params["kind"] === "committed" ? "committed" : "working")
  const working = useChanges(sessionId, "working")
  const committed = useChanges(sessionId, "committed")
  const openView = useOpenView()
  const workingCount = working.listing.kind === "listed" ? working.listing.changes.length : 0
  const committedCount = committed.listing.kind === "listed" ? committed.listing.changes.length : 0
  const kinds = [
    { value: "working" as const, label: "Uncommitted", count: workingCount },
    { value: "committed" as const, label: "Committed", count: committedCount },
  ]
  const chips = (
    <Chips
      label="Changes"
      options={kinds}
      value={kind}
      onChange={(value) => setKind(value === "committed" ? "committed" : "working")}
    />
  )

  const listing = kind === "working" ? working : committed
  switch (working.listing.kind) {
    case "loading":
      return null
    case "deleted":
      return <EmptyMessage>{FOLDER_DELETED}</EmptyMessage>
    case "not_repository":
      return (
        <EmptyMessage>
          This working folder is not in a git repository, so it has no changes to show.
        </EmptyMessage>
      )
    case "failed":
      return <ListingFailure listing={working.listing} retry={working.retry} />
    case "listed":
      break
  }
  if (listing.listing.kind === "loading") return null
  if (listing.listing.kind === "failed")
    return (
      <Stack direction="column" gap={3}>
        {chips}
        <ListingFailure listing={listing.listing} retry={listing.retry} />
      </Stack>
    )
  const changes = listing.listing.kind === "listed" ? listing.listing.changes : []
  const empty =
    changes.length > 0
      ? undefined
      : kind === "committed"
        ? (committedMessage(committed.listing) ?? "No committed changes.")
        : "No uncommitted changes. What the agent changes shows up here."
  return (
    <AllChanges
      sessionId={sessionId}
      kind={kind}
      paths={changes.map((change) => change.path)}
      kinds={kinds}
      onKindChange={setKind}
      {...(empty !== undefined && { empty })}
      onOpenFile={(path) => void openView(sessionId, "files/file", { path })}
    />
  )
}
