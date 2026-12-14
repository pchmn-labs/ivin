import { Atom } from "effect/reactivity"

// The branches the user picked to compare a session's commits with, for as long as the app runs,
// by repository name ("" for a working folder that is one repository); a repository missing here
// compares with its pull request's target branch or origin's default branch.
export const committedBasesOf = Atom.family((_sessionId: string) =>
  Atom.make<Readonly<Record<string, string>>>({}).pipe(Atom.keepAlive),
)
