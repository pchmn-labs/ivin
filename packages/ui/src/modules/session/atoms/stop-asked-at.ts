import { Atom } from "effect/reactivity"

// When the user last asked the session's agent to stop a turn it keeps until it answers.
export const stopAskedAtOf = Atom.family((_sessionId: string) =>
  Atom.make<number | null>(null).pipe(Atom.keepAlive),
)
