import { fileName } from "../../file/rules/file-name.ts"
import type { ConfirmationText } from "../../session/rules/session-confirmation.ts"

export interface TabClosing {
  readonly sessionTitle: string
  readonly stopsAgent: boolean
  readonly unsaved: ReadonlyArray<string>
  readonly busyTerminals: ReadonlyArray<string>
}

export const needsClosePrompt = (closing: TabClosing): boolean =>
  closing.stopsAgent || closing.unsaved.length > 0 || closing.busyTerminals.length > 0

export const closePrompt = ({
  sessionTitle,
  stopsAgent,
  unsaved,
  busyTerminals,
}: TabClosing): ConfirmationText => {
  const lists =
    busyTerminals.length === 0
      ? []
      : [
          {
            label:
              busyTerminals.length === 1
                ? "This terminal is still running and stops:"
                : "These terminals are still running and stop:",
            items: busyTerminals,
            files: false,
          },
        ]
  if (unsaved.length === 0) {
    const stopped = [
      ...(stopsAgent ? ["its agent"] : []),
      ...(busyTerminals.length === 0
        ? []
        : [busyTerminals.length === 1 ? "its terminal" : "its terminals"]),
    ]
    return {
      title: `Close the tab and stop ${stopped.join(" and ")}?`,
      description: stopsAgent
        ? `The agent of “${sessionTitle}” is still running. The session stays under Inactive sessions.`
        : `“${sessionTitle}” stays under Inactive sessions.`,
      lists,
      confirm: "Stop and close",
    }
  }
  const names = unsaved.map(fileName)
  const unsavedText =
    names.length === 1
      ? `${names[0]} has unsaved edits, which are lost.`
      : `${names.length} files have unsaved edits, which are lost: ${names.join(", ")}.`
  return {
    title: `Close “${sessionTitle}” without saving its files?`,
    description: stopsAgent
      ? `${unsavedText} Its agent is still running and stops too.`
      : unsavedText,
    lists,
    confirm: "Close without saving",
  }
}
