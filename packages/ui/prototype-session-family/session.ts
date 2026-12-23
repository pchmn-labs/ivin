import type { Session } from "@ivin/contracts/session"
import { defaultSettings } from "@ivin/contracts/setting"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { DateTime } from "effect"
import { makeFakeServer } from "../src/core/fake-server-client.ts"
import { makeTestSession } from "../src/core/test-session.ts"

export type Theme = "light" | "dark"

const PROJECT = "/dev/shop"

type OwnFields<Item> = Item extends TranscriptItem
  ? Omit<Item, "id" | "sessionId" | "position" | "at">
  : never
export type ItemBody = OwnFields<TranscriptItem>

export const message = (role: "user" | "assistant", text: string): ItemBody => ({
  type: "message",
  role,
  text,
  images: [],
  steer: false,
})

export type Listed = Pick<Session, "id" | "title"> &
  Partial<Session> & { readonly archived?: boolean }

// The app opened on `shown`, with a tab for every session that is not archived.
export const serverWith = (
  theme: Theme,
  shown: string,
  listed: ReadonlyArray<Listed>,
  items: ReadonlyArray<ItemBody>,
) => {
  const now = Date.now()
  const at = DateTime.makeUnsafe(now)
  const server = makeFakeServer({ project: { path: PROJECT, name: "shop", lastOpenedAt: at } })
  listed.forEach(({ archived = false, ...session }, index) => {
    server.sessions.set(
      session.id,
      makeTestSession({
        projectPath: PROJECT,
        statusChangedAt: DateTime.makeUnsafe(now - (index + 1) * 95_000),
        lastActivityAt: at,
        createdAt: DateTime.makeUnsafe(now - (listed.length - index) * 600_000),
        archivedAt: archived ? at : null,
        ...session,
      }),
    )
    server.seedItems(
      session.id,
      (session.id === shown ? items : [message("user", `${session.title}.`)]).map(
        (item, position) => ({
          ...item,
          id: `${session.id}-i${position}`,
          sessionId: session.id,
          position,
          at: now - (items.length - position) * 60_000,
        }),
      ),
    )
    if (!archived && session.id !== shown) server.openTab(session.id)
  })
  server.openTab(shown)
  server.setUserSettings({
    settings: { ...defaultSettings, window: { ...defaultSettings.window, colorScheme: theme } },
    problem: null,
  })
  return server
}
