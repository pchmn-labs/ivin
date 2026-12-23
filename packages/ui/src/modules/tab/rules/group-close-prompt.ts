import { fileName } from "../../file/rules/file-name.ts"
import type { ConfirmationText } from "../../session/rules/session-confirmation.ts"
import type { TabClosing } from "./close-prompt.ts"

const count = (n: number, noun: string) => (n === 1 ? `1 ${noun}` : `${n} ${noun}s`)

// `asking` are the titles of the pages that ask before they close. Null when nothing would be lost.
export const groupClosePrompt = (
  name: string,
  closings: ReadonlyArray<TabClosing>,
  asking: ReadonlyArray<string>,
): ConfirmationText | null => {
  const agents = closings.filter(({ stopsAgent }) => stopsAgent).map((each) => each.sessionTitle)
  const terminals = closings.flatMap(({ busyTerminals }) => busyTerminals)
  const files = closings.flatMap(({ unsaved }) => unsaved.map(fileName))
  const lists = [
    { label: "These agents are still running and stop:", items: agents, files: false },
    { label: "These terminals are still running and stop:", items: terminals, files: false },
    { label: "These files have unsaved edits, which are lost:", items: files, files: true },
    { label: "These pages ask before they close:", items: asking, files: false },
  ].filter(({ items }) => items.length > 0)
  if (lists.length === 0) return null
  const stopped = [
    ...(agents.length > 0 ? [count(agents.length, "agent")] : []),
    ...(terminals.length > 0 ? [count(terminals.length, "terminal")] : []),
  ]
  return {
    title:
      stopped.length > 0
        ? `Close “${name}” and stop ${stopped.join(" and ")}?`
        : files.length > 0
          ? `Close “${name}” without saving its files?`
          : `Close “${name}”?`,
    description: closings.length > 0 ? "Its sessions stay under Closed sessions." : "",
    lists,
    confirm:
      files.length > 0 ? "Close without saving" : stopped.length > 0 ? "Stop and close" : "Close",
  }
}
