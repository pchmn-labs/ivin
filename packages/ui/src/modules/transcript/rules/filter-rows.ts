import type { TranscriptItem } from "@ivin/contracts/transcript"
import type { TranscriptRowDecision, TranscriptRowFilter } from "@ivin/plugin-api/ui"
import { thinkingTitle } from "./turns.ts"

// Most restrictive decision wins across active filters: hide > fold > show.
export const filterDecision = (
  item: TranscriptItem,
  filters: ReadonlyArray<TranscriptRowFilter>,
): TranscriptRowDecision => {
  // The plugin API has no usage or task item: neither is drawn as a row.
  if (filters.length === 0 || item.type === "usage" || item.type === "task") return "show"
  let decision: TranscriptRowDecision = "show"
  for (const filter of filters) {
    const next = filter(item)
    if (next === "hide") return "hide"
    if (next === "fold") decision = "fold"
  }
  return decision
}

const firstLine = (text: string) =>
  text
    .split("\n")
    .find((line) => line.trim() !== "")
    ?.trim() ?? ""

export const foldedRowSummary = (item: TranscriptItem): string => {
  switch (item.type) {
    case "tool_call":
      return item.name
    case "thinking":
      return thinkingTitle(item.text)
    case "message":
      return firstLine(item.text) || (item.role === "user" ? "User message" : "Assistant message")
    case "approval":
      return `Approval: ${item.name}`
    case "question":
      return "Questions"
    case "error":
      return item.message
    case "interruption":
      return "Interrupted"
    case "compaction":
      return "Compacted"
    case "working_folder":
      return "Working folder"
    case "run_option":
      return `Changed ${item.option}`
    case "task_stop":
      return "Stopped task"
    default:
      return item.type
  }
}
