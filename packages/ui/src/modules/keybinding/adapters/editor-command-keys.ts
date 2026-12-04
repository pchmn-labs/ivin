import type { Extension } from "@codemirror/state"
import { type Command, type EditorView, ViewPlugin, keymap } from "@codemirror/view"

export interface EditorCommands {
  readonly commandsFor: (event: KeyboardEvent) => ReadonlyArray<string>
  readonly register: (commandId: string, run: () => unknown) => () => void
}

const keyBridge = (
  commands: EditorCommands,
  table: Readonly<Record<string, Command>>,
  applies: (view: EditorView) => boolean,
): Extension =>
  keymap.of([
    {
      any: (view, event) => {
        if (!applies(view)) return false
        for (const id of commands.commandsFor(event)) {
          const run = table[id]
          // Another command comes first: the window's keyboard handler runs it.
          if (run === undefined) return false
          if (run(view)) return true
        }
        return false
      },
    },
  ])

// Kept after a blur, so the command palette, which takes the focus, still reaches the last editor.
const lastFocusedHandlers = (
  commands: EditorCommands,
  table: Readonly<Record<string, Command>>,
): Extension =>
  ViewPlugin.define((view) => {
    let removes: Array<() => void> = []
    const unregister = () => {
      removes.forEach((remove) => remove())
      removes = []
    }
    const register = () => {
      unregister()
      removes = Object.entries(table).map(([id, run]) => commands.register(id, () => run(view)))
    }
    if (view.hasFocus) register()
    return {
      update: (update) => {
        if (update.focusChanged && view.hasFocus) register()
      },
      destroy: unregister,
    }
  })

// Runs `table`'s commands on the keys bound to them, ahead of the editor's own keymaps of lower precedence.
export const editorCommandKeys = ({
  commands,
  table,
  precedence,
  applies = () => true,
}: {
  readonly commands: EditorCommands
  readonly table: Readonly<Record<string, Command>>
  readonly precedence: (extension: Extension) => Extension
  readonly applies?: (view: EditorView) => boolean
}): Extension => [
  precedence(keyBridge(commands, table, applies)),
  lastFocusedHandlers(commands, table),
]
