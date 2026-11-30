import type { ViewLive } from "@ivin/plugin-api/ui"
import { Atom } from "effect/reactivity"

export interface PublishedLive {
  readonly sessionId: string
  readonly live: ViewLive
}

// What each open view of each session says about its title and closing it, keyed by `<session id>\n<view key>`; published by `ui/view-lives.tsx`.
export const viewLivesAtom = Atom.make<ReadonlyMap<string, PublishedLive>>(new Map()).pipe(
  Atom.keepAlive,
)

export const liveKey = (sessionId: string, viewKey: string) => `${sessionId}\n${viewKey}`
