import type { WorkingFolderChoice } from "@ivin/contracts/session"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { Atom } from "effect/reactivity"
import { settingsAtom } from "../../setting/atoms/settings.ts"

export const workingFolderChoices = makeKeyedValues<WorkingFolderChoice | null>(null)

export const workingFolderChoiceOf = Atom.family((sessionId: string) => {
  const userChoice = workingFolderChoices.of(sessionId)
  return Atom.writable(
    (get): WorkingFolderChoice =>
      get(userChoice) ??
      (get(settingsAtom).worktrees.newSessionFolder === "newWorktree"
        ? { kind: "new_worktree" }
        : { kind: "checkout" }),
    (ctx, choice: WorkingFolderChoice) => ctx.set(userChoice, choice),
  )
})
