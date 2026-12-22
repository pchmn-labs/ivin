import { builtInAgentTools } from "@ivin/contracts/agent-tool"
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
  const settled = []
  ctx.methods.register(
    "visit",
    { description: "Visits a site", agentTool: true, args: { type: "object", properties: { host: { type: "string" } } } },
    async ({ host }, { caller: { sessionId }, signal }) => {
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
      settled.push({ host, choice, aborted: signal.aborted })
      return { sessionId, choice }
    },
  )
  ctx.methods.register("plain", { args: { type: "object" } }, () => "plain")
  ctx.methods.register("settled", {}, () => settled)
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
  until(client["plugin.methods"]({}), (methods) =>
    ["site.visit", "site.plain"].every((id) => methods.some(({ method }) => method === id)),
  )

const approvalsOf = (client: Client, sessionId: string, count: number) =>
  until(
    itemsOf(client, sessionId),
    (items) => items.filter((item) => item.type === "approval").length >= count,
  ).pipe(Effect.map((items) => items.filter((item) => item.type === "approval")))

const settledOf = (client: Client, count: number) =>
  until(
    client["plugin.run"]({ method: "site.settled", args: null }),
    (settled) => Array.isArray(settled) && settled.length >= count,
  )

const visit = (client: Client, sessionId: string, host: string) =>
  client["plugin.callTool"]({ method: "site.visit", args: { host }, sessionId }).pipe(
    Effect.forkChild,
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

test("an agent tool is listed with its schema and gives the agent an MCP server, and a method with a schema that is no agent tool is not offered to the agent", async () => {
  const starts: StartInput[] = []
  const outcome = await withPluginServer(
    writeSitePlugin(),
    (client) =>
      Effect.gen(function* () {
        const methods = yield* untilRegistered(client)
        const sessionId = yield* startTurn(client)
        const plain = yield* client["plugin.callTool"]({
          method: "site.plain",
          args: null,
          sessionId,
        }).pipe(Effect.flip)
        return { methods, plain, sessionId }
      }),
    { scripted: { starts }, turns: [[running]] },
  )
  expect(outcome.methods.find(({ method }) => method === "site.visit")).toMatchObject({
    description: "Visits a site",
    args: { type: "object" },
    agentTool: true,
  })
  expect(outcome.methods.find(({ method }) => method === "site.plain")).toMatchObject({
    agentTool: false,
  })
  expect(outcome.plain.code).toBe("not_found")
  expect(starts[0]?.mcpServers).toEqual([
    expect.objectContaining({
      name: "ivin",
      command: "ivin",
      args: ["mcp"],
      env: expect.objectContaining({ IVIN_SESSION_ID: outcome.sessionId }),
      tools: [...builtInAgentTools, "site_visit"],
    }),
  ])
})

test("with no plugin agent tool, the agent still gets the MCP server, for ivin's own tools", async () => {
  const starts: StartInput[] = []
  await withPluginServer(tempDir("home"), startTurn, { scripted: { starts }, turns: [[running]] })
  expect(starts[0]?.mcpServers).toEqual([
    expect.objectContaining({ name: "ivin", tools: [...builtInAgentTools] }),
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
          method: "site.visit",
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
          method: "site.visit",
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
          method: "site.visit",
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

test("cancelling the tool call leaves its approval unanswered, resolves the request with null, aborts the call's signal and refuses a later answer", async () => {
  const outcome = await withPluginServer(
    writeSitePlugin(),
    (client) =>
      Effect.gen(function* () {
        yield* untilRegistered(client)
        const sessionId = yield* startTurn(client)
        const call = yield* visit(client, sessionId, "example.com")
        const open = yield* approvalOf(client, sessionId)
        yield* Fiber.interrupt(call)
        const settled = yield* settledOf(client, 1)
        const closed = yield* until(itemsOf(client, sessionId), (items) =>
          items.some((item) => item.type === "approval" && item.decision === "unanswered"),
        )
        const lateAnswer = yield* client["session.answerApproval"]({
          sessionId,
          requestId: open.requestId,
          allow: true,
          choice: "always",
        }).pipe(Effect.flip)
        const working = yield* until(client["session.list"]({ projectPath: "/p" }), (sessions) =>
          sessions.some((s) => s.id === sessionId && s.status === "working"),
        )
        return { settled, closed, lateAnswer, working }
      }),
    { turns: [[running]] },
  )
  expect(outcome.settled).toEqual([{ host: "example.com", choice: null, aborted: true }])
  expect(outcome.closed.find((item) => item.type === "approval")).toMatchObject({
    decision: "unanswered",
  })
  expect(outcome.lateAnswer._tag).toBe("ApprovalNotOpen")
  expect(outcome.working.length).toBeGreaterThan(0)
})

test("cancelling one of two tool calls closes only the approval it asked for", async () => {
  const outcome = await withPluginServer(
    writeSitePlugin(),
    (client) =>
      Effect.gen(function* () {
        yield* untilRegistered(client)
        const sessionId = yield* startTurn(client)
        const first = yield* visit(client, sessionId, "first.com")
        yield* approvalsOf(client, sessionId, 1)
        const second = yield* visit(client, sessionId, "second.com")
        const both = yield* approvalsOf(client, sessionId, 2)
        const firstApproval = both.find((item) => item.asked?.title.includes("first.com"))!
        const secondApproval = both.find((item) => item.asked?.title.includes("second.com"))!
        yield* Fiber.interrupt(first)
        yield* settledOf(client, 1)
        yield* client["session.answerApproval"]({
          sessionId,
          requestId: secondApproval.requestId,
          allow: true,
          choice: "session",
        })
        const result = yield* Fiber.join(second)
        const items = yield* approvalsOf(client, sessionId, 2)
        return {
          result,
          first: items.find((item) => item.requestId === firstApproval.requestId),
          second: items.find((item) => item.requestId === secondApproval.requestId),
        }
      }),
    { turns: [[running]] },
  )
  expect(outcome.result).toMatchObject({ choice: "session" })
  expect(outcome.first).toMatchObject({ decision: "unanswered" })
  expect(outcome.second).toMatchObject({ decision: "allow", choice: "session" })
})
