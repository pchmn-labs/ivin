import type { Session } from "@ivin/contracts/session"
import { defaultSettings } from "@ivin/contracts/setting"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { DateTime } from "effect"
import { makeFakeServer } from "../src/core/fake-server-client.ts"
import { makeTestSession } from "../src/core/test-session.ts"

export type Theme = "light" | "dark"

const PROJECT = "/dev/shop"
export const SESSION = "s1"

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

// The app opened on one session, with another in the sidebar.
export const serverWith = (
  theme: Theme,
  session: Pick<Session, "title"> & Partial<Session>,
  items: ReadonlyArray<ItemBody>,
) => {
  const now = Date.now()
  const lastActivityAt = DateTime.makeUnsafe(now)
  const server = makeFakeServer({
    project: { path: PROJECT, name: "shop", lastOpenedAt: lastActivityAt },
  })
  const shared = { projectPath: PROJECT, statusChangedAt: lastActivityAt, lastActivityAt }
  server.sessions.set(SESSION, makeTestSession({ ...shared, ...session, id: SESSION }))
  server.sessions.set(
    "s2",
    makeTestSession({ ...shared, id: "s2", title: "Add a filter to the billing page" }),
  )
  server.seedItems(
    SESSION,
    items.map((item, position) => ({
      ...item,
      id: `i${position}`,
      sessionId: SESSION,
      position,
      at: now - (items.length - position) * 60_000,
    })),
  )
  server.openTab("s2")
  server.openTab(SESSION)
  server.setUserSettings({
    settings: {
      ...defaultSettings,
      window: {
        ...defaultSettings.window,
        colorScheme: theme,
        layout: "panels",
        surface: "relief",
      },
    },
    problem: null,
  })
  return server
}
