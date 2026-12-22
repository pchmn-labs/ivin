import type { ToolCallItem, ToolCallReading } from "@ivin/plugin-api/ui"
import { toolCallShortened } from "./tool-call-shortened.ts"

export const wholeToolCall = async (
  read: (sessionId: string, itemId: string) => Promise<ToolCallReading>,
  sessionId: string,
  item: ToolCallItem,
): Promise<ToolCallItem> => {
  if (!toolCallShortened(item)) return item
  const result = await read(sessionId, item.id)
  if ("failure" in result) throw new Error(result.failure.text)
  return result.item
}
