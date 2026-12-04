import { useDeferredValue, useMemo } from "react"
import {
  EmptyMessage,
  ErrorMessage,
  Tree,
  useFileList,
  type ActionFailure,
  type Session,
} from "@ivin/plugin-api/ui"
import { filterRows } from "../rules/filter-rows.ts"
import type { gitMarks } from "../rules/git-marks.ts"
import { FOLDER_DELETED, LIST_TRUNCATED } from "../rules/messages.ts"
import { OpenFailure } from "./open-failure.tsx"

export function FilteredContent({
  session,
  folder,
  filter,
  marks,
  openFailure,
  open,
  revealId,
}: {
  session: Session
  folder: string | undefined
  filter: string
  marks: ReturnType<typeof gitMarks>
  openFailure: ({ path: string } & ActionFailure) | null
  open: (path: string) => Promise<void>
  revealId: string | null
}) {
  const { listing, retry } = useFileList(session.id, true, folder)
  const query = useDeferredValue(filter)
  const rows = useMemo(
    () => (listing?.kind === "listed" ? filterRows(listing.paths, query, marks) : []),
    [listing, query, marks],
  )
  if (listing === null) return null
  if (listing.kind === "deleted") return <EmptyMessage>{FOLDER_DELETED}</EmptyMessage>
  if (listing.kind === "failed") {
    return (
      <ErrorMessage
        message={listing.failure.text}
        {...(listing.failure.retryable && { onRetry: retry })}
      />
    )
  }
  return (
    <>
      <OpenFailure failure={openFailure} open={open} />
      {listing.truncated && <EmptyMessage>{LIST_TRUNCATED}</EmptyMessage>}
      {rows.length === 0 ? (
        <EmptyMessage>{`No file matches “${filter.trim()}”.`}</EmptyMessage>
      ) : (
        <Tree
          label="Files"
          rows={rows}
          onToggle={() => undefined}
          onOpen={(path) => void open(path)}
          revealId={revealId}
        />
      )}
    </>
  )
}
