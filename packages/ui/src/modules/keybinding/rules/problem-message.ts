import type { KeybindingsFileProblem } from "@ivin/contracts/keybinding"

export const KEYBINDINGS_FILE = "~/.ivin/keybindings.json"

export const fileProblemText = ({ reason, entry }: KeybindingsFileProblem): string =>
  reason === "notJson"
    ? `${KEYBINDINGS_FILE} is not valid JSON`
    : reason === "notAList"
      ? `${KEYBINDINGS_FILE} must hold a list of keybindings`
      : `Keybinding ${entry} in ${KEYBINDINGS_FILE} needs a "key" and a "command"`

export const problemMessage = (problem: KeybindingsFileProblem): string =>
  `${fileProblemText(problem)}. The previous keybindings stay in use until it is fixed.`

export const unreadableKeysMessage = (keys: ReadonlyArray<string>): string =>
  `${KEYBINDINGS_FILE} has keys ivin cannot read, which do nothing: ${keys.map((k) => `"${k}"`).join(", ")}.`
