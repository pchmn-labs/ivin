import { Atom } from "effect/reactivity"

// The branch the user picked to compare a session's commits with, for as long as the app runs;
// null compares with the pull request's target branch or origin's default branch.
export const committedBaseOf = Atom.family((_sessionId: string) =>
  Atom.make<string | null>(null).pipe(Atom.keepAlive),
)
