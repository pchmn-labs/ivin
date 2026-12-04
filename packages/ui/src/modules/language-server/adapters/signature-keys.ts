import { completionStatus } from "@codemirror/autocomplete"
import { nextSignature, prevSignature, showSignatureHelp } from "@codemirror/lsp-client"
import { Prec, type Extension } from "@codemirror/state"
import {
  type EditorCommands,
  editorCommandKeys,
} from "../../keybinding/adapters/editor-command-keys.ts"

// CodeMirror handles the arrow keys before the window's keyboard handler would see them.
export const signatureKeys = (commands: EditorCommands): Extension =>
  editorCommandKeys({
    commands,
    table: {
      "editor.showSignature": showSignatureHelp,
      "editor.nextSignature": nextSignature,
      "editor.previousSignature": prevSignature,
    },
    precedence: Prec.highest,
    // An open completion list owns the arrow keys.
    applies: (view) => completionStatus(view.state) !== "active",
  })
