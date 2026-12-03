import { completionStatus } from "@codemirror/autocomplete"
import { nextSignature, prevSignature, showSignatureHelp } from "@codemirror/lsp-client"
import { Prec, type Extension } from "@codemirror/state"
import { type Command, type EditorView, ViewPlugin, keymap } from "@codemirror/view"

export const SIGNATURE_COMMANDS: Readonly<Record<string, Command>> = {
  "editor.showSignature": showSignatureHelp,
  "editor.nextSignature": nextSignature,
  "editor.previousSignature": prevSignature,
}

export interface EditorCommands {
  // The signature commands the user's keybindings give this key.
  readonly commandsFor: (event: KeyboardEvent) => ReadonlyArray<string>
  // Makes a command run for the focused editor; returns what removes it.
  readonly register: (commandId: string, run: () => unknown) => () => void
}

// The editor keeps the arrow keys for itself, so the keys of these commands are tried here first.
const keyBridge = (commands: EditorCommands): Extension =>
  Prec.highest(
    keymap.of([
      {
        any: (view: EditorView, event: KeyboardEvent) =>
          // An open completion list owns the arrow keys.
          completionStatus(view.state) !== "active" &&
          commands.commandsFor(event).some((id) => SIGNATURE_COMMANDS[id]?.(view) === true),
      },
    ]),
  )

// The command palette runs a command on the editor that has the focus.
const focusedHandlers = (commands: EditorCommands): Extension =>
  ViewPlugin.define((view) => {
    let removes: Array<() => void> = []
    const sync = () => {
      const focused = view.hasFocus
      if (focused && removes.length === 0) {
        removes = Object.entries(SIGNATURE_COMMANDS).map(([id, run]) =>
          commands.register(id, () => run(view)),
        )
      } else if (!focused) {
        removes.forEach((remove) => remove())
        removes = []
      }
    }
    return {
      update: (update) => {
        if (update.focusChanged) sync()
      },
      destroy: () => removes.forEach((remove) => remove()),
    }
  })

export const signatureKeys = (commands: EditorCommands): Extension => [
  keyBridge(commands),
  focusedHandlers(commands),
]
