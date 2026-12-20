import { Atom } from "effect/reactivity"
import type { TabClosing } from "../rules/close-prompt.ts"

// The session tab whose close asks first; `open` turns false as the prompt fades out, keeping its text.
export interface TabClosePrompt {
  readonly projectPath: string
  readonly sessionId: string
  readonly closing: TabClosing
  readonly open: boolean
}

export const tabClosePromptAtom = Atom.make<TabClosePrompt | null>(null).pipe(Atom.keepAlive)
