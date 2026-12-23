import { withAttachedFileLabels } from "@ivin/contracts/attached-file"
import { withBlockLabels } from "@ivin/contracts/message-block"
import type { TranscriptItem, UserMessageEntry } from "@ivin/contracts/transcript"

// Longer than the few lines the window shows of each.
const PREVIEW_LENGTH = 300

const preview = (text: string) =>
  withAttachedFileLabels(withBlockLabels(text)).slice(0, PREVIEW_LENGTH)

// `items`: the session's top-level items in order; a steer belongs to the turn it joined.
export const userMessageEntries = (
  items: ReadonlyArray<TranscriptItem>,
): ReadonlyArray<UserMessageEntry> => {
  const entries: UserMessageEntry[] = []
  for (const item of items) {
    if (item.type !== "message") continue
    if (item.role === "user" && !item.steer)
      entries.push({
        id: item.id,
        position: item.position,
        text: preview(item.text),
        lastAgentMessage: null,
      })
    else if (item.role === "assistant" && entries.length > 0)
      entries[entries.length - 1] = { ...entries.at(-1)!, lastAgentMessage: preview(item.text) }
  }
  return entries
}
