import { useAtomRefresh, useAtomValue } from "@effect/atom-react"
import type { SessionMessage, UiHost } from "@ivin/plugin-api/ui"
import { AsyncResult } from "effect/reactivity"
import { useMemo, useRef } from "react"
import { sessionConversationOf } from "../atoms/session-conversation.ts"
import { conversationFailure } from "../rules/conversation-failure.ts"
import { shownSessionMessage } from "../rules/shown-session-message.ts"

export const useSessionConversation: UiHost["useSessionConversation"] = (sessionId, peerId) => {
  const { lastId, listed } = sessionConversationOf(sessionId, peerId)
  const atom = listed(useAtomValue(lastId))
  const result = useAtomValue(atom)
  const retry = useAtomRefresh(atom)
  const found = AsyncResult.isSuccess(result) ? result.value : undefined
  const messages = useMemo(() => found?.map(shownSessionMessage), [found])
  // The messages stay on screen while a new one has them listed again.
  const last = useRef<{ key: string; messages: ReadonlyArray<SessionMessage> | undefined }>(null)
  const key = `${sessionId} ${peerId}`
  if (messages !== undefined || last.current?.key !== key) last.current = { key, messages }
  return {
    messages: last.current.messages,
    failure: AsyncResult.isFailure(result) && !result.waiting ? conversationFailure : null,
    retry,
  }
}
