import { KeybindingRpcs } from "@ivin/contracts/keybinding"
import { editKeybindings } from "../../modules/keybinding/usecases/edit-keybindings.ts"
import { watchKeybindings } from "../../modules/keybinding/usecases/watch-keybindings.ts"
import { logFailures } from "./log-failures.ts"

export const keybindingHandlers = KeybindingRpcs.toLayer(
  logFailures(
    KeybindingRpcs.of({
      "keybinding.watch": () => watchKeybindings,
      "keybinding.edit": ({ edits }) => editKeybindings(edits),
    }),
  ),
)
