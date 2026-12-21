import { scriptedLater, type StartInput } from "@ivin/harness"
import { Deferred, Effect, Fiber } from "effect"
import { expect, test, vi } from "vitest"
import { type PluginCtxClient as Client, withPluginServer } from "./plugin-ctx-server.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"
import { idle, itemsOf, running } from "./test-scripts.ts"
import { until } from "./test-waits.ts"

// Each test starts the plugin host and compiles with Rolldown.
vi.setConfig({ testTimeout: 60_000 })

const SITE_PLUGIN = `export const activate = (ctx) => {
  ctx.commands.register(
    "visit",
    async ({ host }, { sessionId }) => {
      const choice = await ctx.approvals.request(sessionId, {
        title: "Allow the agent on " + host + "?",
        detail: "It can read and act on its pages.",
        choices: [
          { id: "session", label: "Allow for this session" },
          { id: "always", label: "Always allow" },
          { id: "deny", label: "Deny", deny: true },
          { id: "block", label: "Block the site", deny: true },
        ],
      })
      return { sessionId, choice }
    },
    { description: "Visits a site", input: { type: "object", properties: { host: { type: "string" } } } },
  )
  ctx.commands.register("plain", () => "plain")
}`

const writeSitePlugin = () => {
  const home = tempDir("home")
  writePlugin(home, "site", {
    "package.json": packageJson({ id: "site", server: "src/server.ts" }),
    "src/server.ts": SITE_PLUGIN,
  })
  return home
}

const untilRegistered = (client: Client) =>
  until(client["plugin.commands"]({}), (commands) =>
    ["site.visit", "site.plain"].every((id) => commands.some(({ command }) => command === id)),
  )

const approvalOf = (client: Client, sessionId: string) =>
  until(itemsOf(client, sessionId), (items) => items.some((item) => item.type === "approval")).pipe(
    Effect.map((items) => items.find((item) => item.type === "approval")!),
  )

const startTurn = (client: Client) =>
  Effect.gen(function* () {
    const session = yield* client["session.create"]({ projectPath: "/p" })
    yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "go" })
    yield* until(client["session.list"]({ projectPath: "/p" }), (sessions) =>
      sessions.some((s) => s.id === session.id && s.status === "working"),
    )
    return session.id
  })

test("an agent tool is listed with its input schema, gives the agent an MCP server, and runs only as a tool when it has one", async () => {
  const starts: StartInput[] = []
  const outcome = await withPluginServer(
    writeSitePlugin(),
    (client) =>
      Effect.gen(function* () {
        const commands = yield* untilRegistered(client)
        const sessionId = yield* startTurn(client)
        const plain = yield* client["plugin.callTool"]({
          command: "site.plain",
          args: null,
          sessionId,
        }).pipe(Effect.flip)
        return { commands, plain, sessionId }
      }),
    { scripted: { starts }, turns: [[running]] },
  )
  expect(outcome.commands.find(({ command }) => command === "site.visit")).toMatchObject({
    description: "Visits a site",
    input: { type: "object" },
  })
  expect(outcome.commands.find(({ command }) => command === "site.plain")?.input).toBeUndefined()
  expect(outcome.plain._tag).toBe("CommandNotFound")
  expect(starts[0]?.mcpServers).toEqual([
    expect.objectContaining({
      name: "ivin",
      command: "ivin",
      args: ["mcp"],
      env: expect.objectContaining({ IVIN_SESSION_ID: outcome.sessionId }),
      tools: ["link", "rename_session", "site_visit"],
    }),
  ])
})

test("with no plugin agent tool, the agent still gets the MCP server, for ivin's own tools", async () => {
  const starts: StartInput[] = []
  await withPluginServer(tempDir("home"), startTurn, { scripted: { starts }, turns: [[running]] })
  expect(starts[0]?.mcpServers).toEqual([
    expect.objectContaining({ name: "ivin", tools: ["link", "rename_session"] }),
  ])
})

test("an approval a tool asks for waits in the transcript and resolves with the choice the user picked", async () => {
  const outcome = await withPluginServer(
    writeSitePlugin(),
    (client) =>
      Effect.gen(function* () {
        yield* untilRegistered(client)
        const sessionId = yield* startTurn(client)
        const call = yield* client["plugin.callTool"]({
          command: "site.visit",
          args: { host: "example.com" },
          sessionId,
        }).pipe(Effect.forkChild)
        const open = yield* approvalOf(client, sessionId)
        const waiting = yield* client["session.list"]({ projectPath: "/p" })
        yield* client["session.answerApproval"]({
          sessionId,
          requestId: open.requestId,
          allow: true,
          choice: "always",
        })
        const result = yield* Fiber.join(call)
        const answered = yield* approvalOf(client, sessionId)
        return { open, waiting: waiting.find((s) => s.id === sessionId), result, answered }
      }),
    { turns: [[running]] },
  )
  expect(outcome.open).toMatchObject({
    decision: null,
    asked: { plugin: "site", title: "Allow the agent on example.com?" },
  })
  expect(outcome.waiting).toMatchObject({ status: "waiting", waitingFor: "approval" })
  expect(outcome.result).toMatchObject({ choice: "always" })
  expect(outcome.answered).toMatchObject({ decision: "allow", choice: "always" })
})

test("an approval still open when the turn ends resolves with no choice", async () => {
  const end = Deferred.makeUnsafe<void>()
  const outcome = await withPluginServer(
    writeSitePlugin(),
    (client) =>
      Effect.gen(function* () {
        yield* untilRegistered(client)
        const sessionId = yield* startTurn(client)
        const call = yield* client["plugin.callTool"]({
          command: "site.visit",
          args: { host: "example.com" },
          sessionId,
        }).pipe(Effect.forkChild)
        yield* approvalOf(client, sessionId)
        yield* Deferred.succeed(end, undefined)
        return yield* Fiber.join(call)
      }),
    { turns: [[running, scriptedLater(end, [idle])]] },
  )
  expect(outcome).toMatchObject({ choice: null })
})

test("a deny choice is recorded as denied, whatever allow the answer says", async () => {
  const outcome = await withPluginServer(
    writeSitePlugin(),
    (client) =>
      Effect.gen(function* () {
        yield* untilRegistered(client)
        const sessionId = yield* startTurn(client)
        const call = yield* client["plugin.callTool"]({
          command: "site.visit",
          args: { host: "example.com" },
          sessionId,
        }).pipe(Effect.forkChild)
        const open = yield* approvalOf(client, sessionId)
        yield* client["session.answerApproval"]({
          sessionId,
          requestId: open.requestId,
          allow: true,
          choice: "block",
        })
        return { result: yield* Fiber.join(call), answered: yield* approvalOf(client, sessionId) }
      }),
    { turns: [[running]] },
  )
  expect(outcome.result).toMatchObject({ choice: "block" })
  expect(outcome.answered).toMatchObject({ decision: "deny", choice: "block" })
})
