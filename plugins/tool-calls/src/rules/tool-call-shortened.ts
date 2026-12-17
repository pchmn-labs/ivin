import type { ToolCallItem } from "@ivin/plugin-api/ui"

export const toolCallShortened = (item: ToolCallItem): boolean =>
  (item.output !== null && (item.outputSize ?? item.output.length) > item.output.length) ||
  (item.inputSizes?.length ?? 0) > 0
