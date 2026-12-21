import { Effect } from "effect"
import { expect, test, vi } from "vitest"
import { type PluginCtxClient as Client, withPluginServer } from "./plugin-ctx-server.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"
import { idle, itemsOf, running } from "./test-scripts.ts"
import { until } from "./test-waits.ts"

// Each test starts the plugin host and compiles with Rolldown.
vi.setConfig({ testTimeout: 60_000 })

const PLUGIN = `export const activate = (ctx) => {
  const attempt = (call) => call.then(() => "done", (error) => error.message)
  ctx.commands.register("caller.send", ({ id, text }) => ctx.sessions.send(id, text).then((s) => s.id))
  ctx.commands.register("caller.create", ({ projectPath, text }) =>
    ctx.sessions.create({ projectPath, text }).then((s) => s.id))
  ctx.commands.register("caller.tryCreate", ({ projectPath }) =>
    attempt(ctx.sessions.create({ projectPath })))
}`

const writeCaller = (sessions?: string[]) => {
  const home = tempDir("home")
  writePlugin(home, "caller", {
    "package.json": packageJson({
      id: "caller",
      server: "src/server.ts",
      ...(sessions === undefined ? {} : { permissions: { sessions } }),
    }),
    "src/server.ts": PLUGIN,
  })
  return home
}

const registered = (client: Client) =>
  until(client["plugin.commands"]({}), (commands) =>
    commands.some(({ command }) => command === "caller.create"),
  )

const run = (client: Client, command: string, args: object) =>
  client["plugin.run"]({ command, args })

const userMessages = (client: Client, sessionId: string) =>
  itemsOf(client, sessionId).pipe(
    Effect.map((items) => items.filter((item) => item.type === "message" && item.role === "user")),
  )

test("a server half sends a message to a session, which starts its turn and shows the plugin as its sender", async () => {
  const outcome = await withPluginServer(
    writeCaller(["send"]),
    (client) =>
      Effect.gen(function* () {
        yield* registered(client)
        yield* client["project.open"]({ path: "/p" })
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* run(client, "caller.send", { id: session.id, text: "hello from a plugin" })
        const messages = yield* until(userMessages(client, session.id), (items) => items.length > 0)
        yield* until(client["session.list"]({ projectPath: "/p" }), (sessions) =>
          sessions.some((s) => s.id === session.id && s.status === "idle"),
        )
        return messages
      }),
    { turns: [[running, idle]] },
  )
  expect(outcome).toMatchObject([
    { text: "hello from a plugin", sender: { _tag: "plugin", pluginId: "caller" } },
  ])
})

test("a server half creates a session with a first message, whose tab opens in its project, and one without the permission is refused", async () => {
  const outcome = await withPluginServer(
    writeCaller(["send", "create"]),
    (client) =>
      Effect.gen(function* () {
        yield* registered(client)
        yield* client["project.open"]({ path: "/p" })
        const id = (yield* run(client, "caller.create", {
          projectPath: "/p",
          text: "first message",
        })) as string
        const tabs = yield* client["tab.list"]({ projectPath: "/p" })
        const messages = yield* until(userMessages(client, id), (items) => items.length > 0)
        return { id, tabs: tabs.tabs, selected: tabs.selectedSessionId, messages }
      }),
    { turns: [[running, idle]] },
  )
  expect(outcome.tabs).toMatchObject([{ sessionId: outcome.id }])
  expect(outcome.selected).not.toBe(outcome.id)
  expect(outcome.messages).toMatchObject([{ text: "first message" }])

  const refused = await withPluginServer(writeCaller(), (client) =>
    Effect.gen(function* () {
      yield* registered(client)
      yield* client["project.open"]({ path: "/p" })
      return yield* run(client, "caller.tryCreate", { projectPath: "/p" })
    }),
  )
  expect(refused).toContain("sessions: create")
})
