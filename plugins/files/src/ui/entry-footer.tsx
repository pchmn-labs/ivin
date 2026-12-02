import { ErrorMessage } from "@ivin/plugin-api/ui"
import type { Failure } from "../hooks/use-entry-actions.ts"

// Why the name typed cannot be used, else why the last action on the tree failed.
export function EntryFooter({
  problem,
  failure,
  onDismiss,
}: {
  problem: string | null
  failure: Failure | null
  onDismiss: () => void
}) {
  if (problem !== null) return <ErrorMessage message={problem} />
  if (failure === null) return null
  return (
    <ErrorMessage
      message={failure.text}
      {...(failure.retryable && failure.retry !== undefined
        ? { onRetry: failure.retry }
        : { action: { label: "Dismiss", onSelect: onDismiss } })}
    />
  )
}
