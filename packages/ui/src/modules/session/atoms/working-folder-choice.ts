import type { WorkingFolderChoice } from "@ivin/contracts/session"
import { strongFamily } from "@ivin/state/strong-family"
import { Atom } from "effect/reactivity"
import { settingsAtom } from "../../setting/atoms/settings.ts"

export const workingFolderChoiceOf = strongFamily((_sessionId: string) => {
  const userChoice = Atom.make<WorkingFolderChoice | null>(null).pipe(Atom.keepAlive)
  return Atom.writable(
    (get): WorkingFolderChoice =>
      get(userChoice) ??
      (get(settingsAtom).worktrees.newSessionFolder === "newWorktree"
        ? { kind: "new_worktree" }
        : { kind: "checkout" }),
    (ctx, choice: WorkingFolderChoice) => ctx.set(userChoice, choice),
  ).pipe(Atom.keepAlive)
})
