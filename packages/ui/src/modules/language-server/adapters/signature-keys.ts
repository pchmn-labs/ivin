import { completionStatus } from "@codemirror/autocomplete"
import { nextSignature, prevSignature, showSignatureHelp } from "@codemirror/lsp-client"
import { Prec, type Extension } from "@codemirror/state"
import {
  type EditorCommands,
  editorCommandKeys,
} from "../../keybinding/adapters/editor-command-keys.ts"

export const signatureKeys = (commands: EditorCommands): Extension =>
  editorCommandKeys({
    commands,
    table: {
      "editor.showSignature": showSignatureHelp,
      "editor.nextSignature": nextSignature,
      "editor.previousSignature": prevSignature,
    },
    // CodeMirror's own arrow keys would run first otherwise.
    precedence: Prec.highest,
    // An open completion list owns the arrow keys.
    applies: (view) => completionStatus(view.state) !== "active",
  })
