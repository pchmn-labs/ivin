import type { ViewLive } from "@ivin/plugin-api/ui"
import { Atom } from "effect/reactivity"

export interface PublishedLive {
  // A session's id, `pageOwner` of a project, or `WINDOW_OWNER`.
  readonly owner: string
  readonly live: ViewLive
}

// What each open view says about its title and closing it, keyed by `<owner>\n<view key>`; published by `ui/view-lives.tsx`.
export const viewLivesAtom = Atom.make<ReadonlyMap<string, PublishedLive>>(new Map()).pipe(
  Atom.keepAlive,
)

export const liveKey = (owner: string, viewKey: string) => `${owner}\n${viewKey}`

// Never a session id, which has no line break.
export const pageOwner = (projectPath: string) => `page\n${projectPath}`
export const WINDOW_OWNER = "window\n"

export const viewAddressesAtom = Atom.make<ReadonlyMap<string, string>>(new Map()).pipe(
  Atom.keepAlive,
)
