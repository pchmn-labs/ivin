import { type KeybindingEdit, KeybindingsFileInvalid } from "@ivin/contracts/keybinding"
import { Effect } from "effect"
import { editKeybindingsText } from "../rules/edit-keybindings-text.ts"
import { KeybindingsFile } from "./keybindings-file.ts"

export const editKeybindings = (edits: ReadonlyArray<KeybindingEdit>) =>
  Effect.gen(function* () {
    const file = yield* KeybindingsFile
    yield* file.edit((text) => {
      const edited = editKeybindingsText(text, edits)
      return edited.ok
        ? Effect.succeed(edited.text)
        : Effect.fail(
            new KeybindingsFileInvalid({
              path: file.path,
              reason: edited.reason,
              entry: edited.entry,
            }),
          )
    })
  })
