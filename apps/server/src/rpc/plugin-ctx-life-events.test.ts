import type { HarnessOutput } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { expect, test, vi } from "vitest"
import { type PluginCtxClient as Client, withPluginServer } from "./plugin-ctx-server.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"
import { until } from "./test-waits.ts"

vi.setConfig({ testTimeout: 60_000 })

const turn: readonly HarnessOutput[] = [
  { type: "status", status: "running", raw: null },
  { type: "status", status: "idle", raw: null },
]

const listener = (home: string, activate: string) =>
  writePlugin(home, "listener", {
    "package.json": packageJson({ id: "listener", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => {
  const log = []
  ${activate}
  ctx.commands.register("listener.log", () => log)
  ctx.commands.register("listener.status", async (args) => (await ctx.sessions.get(args.id))?.status ?? null)
}`,
  })

const logOf = (client: Client, done: (log: string[]) => boolean) =>
  until(
    client["plugin.run"]({ command: "listener.log", args: null }).pipe(
      Effect.orElseSucceed(() => [] as unknown),
    ),
    (value) => Array.isArray(value) && done(value as string[]),
  ) as Effect.Effect<string[], unknown>

const ready = (client: Client) =>
  until(client["plugin.status"](), (s) => s.some((p) => p.server === "active"))

test("a server half hears a session start once, its changes with the previous state, and its archive, restore and deletion without a change", async () => {
  const home = tempDir("home")
  listener(
    home,
    `ctx.events.on("session.started", () => log.push("started"))
  ctx.events.on("session.changed", ({ session: s, previous }) => {
    if (s.title !== previous.title) log.push("renamed " + previous.title + " -> " + s.title)
    else log.push("changed")
  })
  ctx.events.on("session.archived", ({ session: s }) => log.push("archived " + (s.archivedAt !== null)))
  ctx.events.on("session.restored", ({ session: s }) => log.push("restored " + (s.archivedAt === null)))
  ctx.events.on("session.deleted", (event) => log.push("deleted " + JSON.stringify(event)))`,
  )
  const { log, sessionId } = await withPluginServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* ready(client)
        const { id: sessionId } = yield* client["session.create"]({ projectPath: "/p" })
        const idle = until(
          client["plugin.run"]({ command: "listener.status", args: { id: sessionId } }),
          (status) => status === "idle",
        )
        yield* client["session.sendMessage"]({ sessionId, messageId: "m1", text: "First" })
        yield* logOf(client, (log) => log.includes("started"))
        yield* idle
        yield* client["session.sendMessage"]({ sessionId, messageId: "m2", text: "Second" })
        yield* idle
        yield* client["session.rename"]({ sessionId, title: "Renamed", by: "user" })
        yield* logOf(client, (log) => log.includes("renamed First -> Renamed"))
        yield* client["session.archive"]({ sessionId })
        yield* client["session.restore"]({ sessionId })
        yield* client["session.delete"]({ sessionId })
        const log = yield* logOf(client, (log) => log.some((line) => line.startsWith("deleted")))
        return { log, sessionId }
      }),
    { turns: [turn, turn] },
  )
  expect(log.filter((line) => line === "started")).toHaveLength(1)
  expect(log.slice(log.indexOf("renamed First -> Renamed"))).toEqual([
    "renamed First -> Renamed",
    "archived true",
    "restored true",
    `deleted ${JSON.stringify({ sessionId })}`,
  ])
})

test("a server half hears each tab open and close, a session's and a page's, however it closes", async () => {
  const home = tempDir("home")
  listener(
    home,
    `const name = (tab) => "sessionId" in tab ? tab.sessionId : tab.view + " " + JSON.stringify(tab.params)
  ctx.events.on("tab.opened", ({ tab }) => log.push("opened " + name(tab)))
  ctx.events.on("tab.closed", ({ tab }) => log.push("closed " + name(tab)))`,
  )
  const { log, ids } = await withPluginServer(home, (client) =>
    Effect.gen(function* () {
      yield* ready(client)
      yield* client["project.open"]({ path: "/p" })
      const create = () =>
        client["session.create"]({ projectPath: "/p" }).pipe(Effect.map((session) => session.id))
      const ids = {
        byX: yield* create(),
        archived: yield* create(),
        deleted: yield* create(),
        byProject: yield* create(),
      }
      const closedPage = { view: "notes/card", params: { id: "2" } }
      yield* client["tab.open"]({ sessionId: ids.byX })
      yield* client["tab.open"]({ sessionId: ids.archived })
      yield* client["tab.open"]({ sessionId: ids.deleted })
      yield* client["tab.openPage"]({ projectPath: "/p", page: closedPage })
      yield* client["tab.closePage"]({ projectPath: "/p", page: closedPage })
      yield* client["tab.openPage"]({
        projectPath: "/p",
        page: { view: "notes/board", params: { id: "1" } },
      })
      yield* client["tab.close"]({ sessionId: ids.byX })
      yield* client["session.archive"]({ sessionId: ids.archived })
      yield* client["session.delete"]({ sessionId: ids.deleted })
      yield* client["tab.open"]({ sessionId: ids.byProject })
      yield* client["project.close"]({ path: "/p" })
      const log = yield* logOf(client, (log) => log.length >= 12)
      return { log, ids }
    }),
  )
  const page = 'notes/board {"id":"1"}'
  const card = 'notes/card {"id":"2"}'
  expect(log.slice(0, 10)).toEqual([
    `opened ${ids.byX}`,
    `opened ${ids.archived}`,
    `opened ${ids.deleted}`,
    `opened ${card}`,
    `closed ${card}`,
    `opened ${page}`,
    `closed ${ids.byX}`,
    `closed ${ids.archived}`,
    `closed ${ids.deleted}`,
    `opened ${ids.byProject}`,
  ])
  expect(log.slice(10).toSorted()).toEqual([`closed ${ids.byProject}`, `closed ${page}`].toSorted())
})
