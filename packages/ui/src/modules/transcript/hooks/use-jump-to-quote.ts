import type { QuotedText } from "@ivin/contracts/quoted-text"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { useJumpToItem } from "./use-jump-to-item.ts"

export const useJumpToQuote = (sessionId: string) => {
  const jump = useJumpToItem()
  return async ({ itemId, range, text }: QuotedText) => {
    const light = range === undefined ? ("message" as const) : { ...range, text }
    const failure = await jump(sessionId, itemId, undefined, light)
    if (failure === undefined) return
    // A message recalled from another session of the project keeps its quotes.
    notify({
      message: failure.retryable
        ? failure.text
        : "The quoted text is not in this session's transcript.",
    })
  }
}
