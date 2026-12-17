import { makeKeyedValues } from "@ivin/state/keyed-values"

// The branches the user picked to compare a session's commits with, while its tab is open,
// by repository name ("" for a working folder that is one repository); a repository missing here
// compares with its pull request's target branch or origin's default branch.
export const committedBases = makeKeyedValues<Readonly<Record<string, string>>>({})

export const committedBasesOf = committedBases.of
