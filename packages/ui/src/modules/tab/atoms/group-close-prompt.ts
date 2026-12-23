import type { Tab } from "@ivin/contracts/tab"
import { Atom } from "effect/reactivity"
import type { ConfirmationText } from "../../session/rules/session-confirmation.ts"

// The group, or the tabs selected together, whose close asks first; `open` turns false as the prompt fades out, keeping its text.
export interface GroupClosePrompt {
  readonly tabs: ReadonlyArray<Tab>
  readonly text: ConfirmationText
  readonly open: boolean
}

export const groupClosePromptAtom = Atom.make<GroupClosePrompt | null>(null).pipe(Atom.keepAlive)
