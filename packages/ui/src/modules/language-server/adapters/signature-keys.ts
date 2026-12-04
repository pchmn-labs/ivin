import { completionStatus } from "@codemirror/autocomplete"
import { nextSignature, prevSignature, showSignatureHelp } from "@codemirror/lsp-client"
import { Prec, type Extension } from "@codemirror/state"
import { type Command, type EditorView, ViewPlugin, keymap } from "@codemirror/view"

const SIGNATURE_COMMANDS: Readonly<Record<string, Command>> = {
  "editor.showSignature": showSignatureHelp,
  "editor.nextSignature": nextSignature,
  "editor.previousSignature": prevSignature,
}

export interface EditorCommands {
  readonly commandsFor: (event: KeyboardEvent) => ReadonlyArray<string>
  readonly register: (commandId: string, run: () => unknown) => () => void
}

// CodeMirror handles the arrow keys before the window's keyboard handler would see them.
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

// Kept after a blur, so the command palette, which takes the focus, still reaches the last editor.
const lastFocusedHandlers = (commands: EditorCommands): Extension =>
  ViewPlugin.define((view) => {
    let removes: Array<() => void> = []
    const unregister = () => {
      removes.forEach((remove) => remove())
      removes = []
    }
    const register = () => {
      unregister()
      removes = Object.entries(SIGNATURE_COMMANDS).map(([id, run]) =>
        commands.register(id, () => run(view)),
      )
    }
    if (view.hasFocus) register()
    return {
      update: (update) => {
        if (update.focusChanged && view.hasFocus) register()
      },
      destroy: unregister,
    }
  })

export const signatureKeys = (commands: EditorCommands): Extension => [
  keyBridge(commands),
  lastFocusedHandlers(commands),
]
