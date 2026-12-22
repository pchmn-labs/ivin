import { Effect } from "effect"
import { expect, test, vi } from "vitest"
import { SHORT_TEXT_LIMIT } from "../modules/transcript/rules/shorten-tool-call.ts"
import { withPluginServer } from "./plugin-ctx-server.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"
import { until } from "./test-waits.ts"

vi.setConfig({ testTimeout: 60_000 })

test("a server half hears of a session's creation and of each event of its transcript, including those with a field left undefined", async () => {
  const home = tempDir("home")
  writePlugin(home, "listener", {
    "package.json": packageJson({ id: "listener", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => {
  const seen = []
  ctx.events.on("session.created", () => seen.push("created"))
  ctx.events.on("transcript.event", ({ event }) => seen.push(event.type))
  ctx.commands.register("listener.seen", () => seen)
}`,
  })
  const seen = await withPluginServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* until(client["plugin.status"](), (s) => s.some((p) => p.server === "active"))
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "hi" })
        return yield* until(
          client["plugin.run"]({ command: "listener.seen", args: null }).pipe(
            Effect.orElseSucceed(() => [] as unknown),
          ),
          (value) => Array.isArray(value) && value.includes("tool_result"),
        )
      }),
    {
      turns: [
        [
          {
            type: "tool_call",
            toolCallId: "t1",
            name: "Bash",
            input: { command: "ls" },
            raw: null,
          },
          { type: "tool_result", toolCallId: "t1", output: "a", isError: false, raw: null },
        ],
      ],
    },
  )
  expect(seen).toContain("created")
  expect(seen).toContain("tool_call")
})

test("a server half gets a tool call's long input and output shortened on the way out", async () => {
  const home = tempDir("home")
  writePlugin(home, "listener", {
    "package.json": packageJson({ id: "listener", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => {
  const seen = []
  let resultId = null
  ctx.events.on("transcript.event", ({ event }) => {
    if (event.type === "tool_call")
      seen.push({
        type: "call",
        contentLength: event.input.content.length,
        contentSizes: event.inputSizes,
      })
    if (event.type === "tool_result") {
      resultId = event.id
      seen.push({ type: "result", outputLength: event.output.length, outputSize: event.outputSize })
    }
  })
  ctx.commands.register("listener.seen", () => seen)
  ctx.commands.register("listener.full", async () => {
    if (resultId === null) return null
    const event = await ctx.transcript.getEvent(resultId)
    return typeof event?.output === "string" ? event.output.length : null
  })
}`,
  })
  const content = `${"line\\n".repeat(200_000)}end`
  const output = `${"x".repeat(1_000_000)}end`
  const { seen, fullOutputLength } = await withPluginServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* until(client["plugin.status"](), (s) => s.some((p) => p.server === "active"))
        const session = yield* client["session.create"]({ projectPath: "/p" })
        yield* client["session.sendMessage"]({ sessionId: session.id, messageId: "m1", text: "hi" })
        const seen = yield* until(
          client["plugin.run"]({ command: "listener.seen", args: null }).pipe(
            Effect.orElseSucceed(() => [] as unknown),
          ),
          (value) =>
            Array.isArray(value) &&
            value.some((event) => (event as { type: string }).type === "result"),
        )
        const fullOutputLength = yield* until(
          client["plugin.run"]({ command: "listener.full", args: null }).pipe(
            Effect.orElseSucceed(() => null),
          ),
          (value) => typeof value === "number",
        )
        return { seen, fullOutputLength }
      }),
    {
      turns: [
        [
          {
            type: "tool_call",
            toolCallId: "t1",
            name: "Write",
            input: { file_path: "/w/big.ts", content },
            raw: null,
          },
          { type: "tool_result", toolCallId: "t1", output, isError: false, raw: null },
        ],
      ],
    },
  )
  expect(seen).toMatchObject([
    {
      type: "call",
      contentLength: SHORT_TEXT_LIMIT - "/w/big.ts".length,
      contentSizes: [{ path: "content", size: content.length }],
    },
    { type: "result", outputLength: SHORT_TEXT_LIMIT, outputSize: output.length },
  ])
  expect(fullOutputLength).toBe(output.length)
})

test("an event name ivin does not have is an error in the plugin's log, and the plugin still runs", async () => {
  const home = tempDir("home")
  writePlugin(home, "listener", {
    "package.json": packageJson({ id: "listener", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => {
  ctx.events.on("session.renamed", () => {})
}`,
  })
  const log = await withPluginServer(home, (client) =>
    Effect.gen(function* () {
      yield* until(client["plugin.status"](), (s) => s.some((p) => p.server === "active"))
      return yield* client["plugin.readLog"]({ id: "listener" })
    }),
  )
  expect(log).toContainEqual(expect.stringContaining("ivin has no event named session.renamed."))
})
