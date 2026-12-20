import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { tabKey, TabRpcs, type SubView } from "@ivin/contracts/tab"
import { Effect, Layer } from "effect"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { layerFsUserPlugins } from "../modules/plugin/adapters/fs-user-plugins.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { layerTabServices, tabHandlers } from "./handlers/tab.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"

const TabPageRpcs = ProjectRpcs.merge(SessionRpcs, TabRpcs)
type Client = ClientOf<typeof TabPageRpcs>
const { makeClient, serverLayer } = testServerFor(
  TabPageRpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, tabHandlers),
  layerTabServices,
)

const withServer = <A, E>(
  db: DatabaseSync,
  use: (client: Client) => Effect.Effect<A, E>,
  home = mkdtempSync(join(tmpdir(), "ivin-page-")),
) =>
  Effect.runPromise(
    makeClient().pipe(
      Effect.flatMap(use),
      Effect.provide(
        Layer.provide(
          serverLayer({
            db,
            imageFolder: join(home, "images"),
            scripted: { starts: [], closed: [] },
          }),
          layerFsUserPlugins(home),
        ),
      ),
      Effect.scoped,
    ),
  )

const note = (id: string): SubView => ({ view: "notes/note", params: { id } })

const withSession = (client: Client, projectPath: string) =>
  Effect.gen(function* () {
    yield* client["project.open"]({ path: projectPath })
    const { id } = yield* client["session.create"]({ projectPath })
    yield* client["tab.open"]({ sessionId: id })
    return id
  })

test("a page opens as a tab after the session tabs and is selected; an equal page only selects it", async () => {
  const { sessionId, opened, back, again } = await withServer(newDatabase(), (client) =>
    Effect.gen(function* () {
      const sessionId = yield* withSession(client, "/a/first")
      const opened = yield* client["tab.openPage"]({ projectPath: "/a/first", page: note("1") })
      const back = yield* client["tab.open"]({ sessionId })
      const again = yield* client["tab.openPage"]({
        projectPath: "/a/first",
        page: { view: "notes/note", params: { id: "1" } },
      })
      return { sessionId, opened, back, again }
    }),
  )

  expect(opened.tabs).toEqual([
    { kind: "session", sessionId, projectPath: "/a/first" },
    { kind: "page", page: note("1"), projectPath: "/a/first" },
  ])
  expect(opened.selectedPage).toEqual(note("1"))
  expect(opened.selectedSessionId).toBeNull()
  expect(back.selectedPage).toBeNull()
  expect(back.selectedSessionId).toBe(sessionId)
  expect(again.tabs).toHaveLength(2)
  expect(again.selectedPage).toEqual(note("1"))
})

test("the same page opened in two projects makes one tab in each", async () => {
  const { first, second } = await withServer(newDatabase(), (client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/a/first" })
      yield* client["project.open"]({ path: "/a/second" })
      return {
        first: yield* client["tab.openPage"]({ projectPath: "/a/first", page: note("1") }),
        second: yield* client["tab.openPage"]({ projectPath: "/a/second", page: note("1") }),
      }
    }),
  )

  expect(first.tabs).toEqual([{ kind: "page", page: note("1"), projectPath: "/a/first" }])
  expect(second.tabs).toEqual([{ kind: "page", page: note("1"), projectPath: "/a/second" }])
})

test("opening a page in a project that is not open fails", async () => {
  const error = await withServer(newDatabase(), (client) =>
    Effect.flip(client["tab.openPage"]({ projectPath: "/a/never", page: note("1") })),
  )

  expect(error._tag).toBe("ProjectNotOpen")
})

test("closing the selected page selects its neighbour, which can be a session's tab", async () => {
  const { sessionId, closed, last } = await withServer(newDatabase(), (client) =>
    Effect.gen(function* () {
      const sessionId = yield* withSession(client, "/a/first")
      yield* client["tab.openPage"]({ projectPath: "/a/first", page: note("1") })
      yield* client["tab.openPage"]({ projectPath: "/a/first", page: note("2") })
      yield* client["tab.openPage"]({ projectPath: "/a/first", page: note("1") })
      const closed = yield* client["tab.closePage"]({ projectPath: "/a/first", page: note("1") })
      const last = yield* client["tab.closePage"]({ projectPath: "/a/first", page: note("2") })
      return { sessionId, closed, last }
    }),
  )

  expect(closed.tabs.map(tabKey)).toEqual([sessionId, tabKey(closed.tabs[1]!)])
  expect(closed.selectedPage).toEqual(note("2"))
  expect(last.tabs.map(tabKey)).toEqual([sessionId])
  expect(last.selectedSessionId).toBe(sessionId)
})

test("closing the selected session tab can select a page", async () => {
  const closed = await withServer(newDatabase(), (client) =>
    Effect.gen(function* () {
      const sessionId = yield* withSession(client, "/a/first")
      yield* client["tab.openPage"]({ projectPath: "/a/first", page: note("1") })
      yield* client["tab.open"]({ sessionId })
      return yield* client["tab.close"]({ sessionId })
    }),
  )

  expect(closed.selectedPage).toEqual(note("1"))
})

test("pages and session tabs reorder together, and come back after a restart in their order and selection", async () => {
  const db = newDatabase()
  const home = mkdtempSync(join(tmpdir(), "ivin-page-"))
  const sessionId = await withServer(
    db,
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* withSession(client, "/a/first")
        const bar = yield* client["tab.openPage"]({ projectPath: "/a/first", page: note("1") })
        yield* client["tab.reorder"]({
          projectPath: "/a/first",
          keys: [tabKey(bar.tabs[1]!), sessionId],
        })
        return sessionId
      }),
    home,
  )

  const bar = await withServer(
    db,
    (client) => client["tab.list"]({ projectPath: "/a/first" }),
    home,
  )

  expect(bar.tabs).toEqual([
    { kind: "page", page: note("1"), projectPath: "/a/first" },
    { kind: "session", sessionId, projectPath: "/a/first" },
  ])
  expect(bar.selectedPage).toEqual(note("1"))
})

test("a page whose view declares restore: false is gone after a restart, and its selection goes to the last tab", async () => {
  const db = newDatabase()
  const home = mkdtempSync(join(tmpdir(), "ivin-page-"))
  const folder = join(home, "plugins", "notes")
  mkdirSync(folder, { recursive: true })
  const views = {
    note: {
      title: "Note",
      icon: "file",
      placements: ["page"],
      defaultPlacement: "page",
      restore: false,
    },
  }
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({ name: "notes", ivin: { id: "notes", ui: "ui.tsx", views } }),
  )
  const sessionId = await withServer(
    db,
    (client) =>
      Effect.gen(function* () {
        const sessionId = yield* withSession(client, "/a/first")
        yield* client["tab.openPage"]({ projectPath: "/a/first", page: note("1") })
        return sessionId
      }),
    home,
  )

  const bar = await withServer(
    db,
    (client) => client["tab.list"]({ projectPath: "/a/first" }),
    home,
  )

  expect(bar.tabs.map(tabKey)).toEqual([sessionId])
  expect(bar.selectedSessionId).toBe(sessionId)
})

test("closing a project closes its pages", async () => {
  const bar = await withServer(newDatabase(), (client) =>
    Effect.gen(function* () {
      yield* client["project.open"]({ path: "/a/first" })
      yield* client["tab.openPage"]({ projectPath: "/a/first", page: note("1") })
      yield* client["project.close"]({ path: "/a/first" })
      yield* client["project.open"]({ path: "/a/first" })
      return yield* client["tab.list"]({ projectPath: "/a/first" })
    }),
  )

  expect(bar.tabs).toEqual([])
})
