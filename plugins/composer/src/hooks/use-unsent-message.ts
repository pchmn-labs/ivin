import { useEffect, useState } from "react"
import type { Draft } from "@ivin/plugin-api/ui"
import { withUnsentMessage } from "../rules/draft.ts"

const restoredFailures = new Map<string, string>()

export function useUnsentMessage(
  record: string,
  failure: { readonly message: string } | null,
  draft: Draft,
  setDraft: (update: (current: Draft) => Draft) => void,
) {
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null)
  const failureKey = failure && JSON.stringify(failure)

  useEffect(() => {
    if (failure === null || failureKey === null) return
    // Once per failure, so text the user removed stays removed when the composer mounts again.
    if (restoredFailures.get(record) === failureKey) return
    restoredFailures.set(record, failureKey)
    setCopied(null)
    setDraft((current) => withUnsentMessage(current, failure))
  }, [failureKey])

  const inField = failure !== null && draft.text === failure.message
  const copy = () => {
    if (failure === null) return
    void navigator.clipboard.writeText(failure.message).then(
      () => setCopied("copied"),
      () => setCopied("failed"),
    )
  }
  const note = inField
    ? "Your message is back in the field."
    : copied === "copied"
      ? "Copied. Your draft is kept."
      : copied === "failed"
        ? "The message could not be copied. Retry."
        : "Your draft is kept."
  return { inField, note, copy }
}
