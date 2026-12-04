import { Atom } from "effect/reactivity"
import type { ServerState } from "../../../core/desktop-bridge.ts"

// Kept with no reader: a state the bridge writes before the window reads it would fall back to running.
export const serverStateAtom = Atom.make<ServerState>({ kind: "running" }).pipe(Atom.keepAlive)
