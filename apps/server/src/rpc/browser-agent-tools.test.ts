import { ivinInstructions } from "@ivin/contracts/agent-tool"
import type { WebPageDriverRequest, WebPageInfo } from "@ivin/contracts/web-page"
import type { StartInput } from "@ivin/harness"
import { Effect, Fiber, Layer } from "effect"
import { cpSync, mkdirSync } from "node:fs"
import { join, resolve } from "node:path"
import { expect, test, vi } from "vitest"
import { WebPageDriver } from "../modules/plugin/usecases/web-page-driver.ts"
import { type PluginCtxClient as Client, withPluginServer } from "./plugin-ctx-server.ts"
import { tempDir } from "./plugin-test-server.ts"
import { itemsOf, running } from "./test-scripts.ts"
import { until } from "./test-waits.ts"

vi.setConfig({ testTimeout: 60_000 })

const BROWSER_PLUGIN = resolve(import.meta.dirname, "../../../../plugins/browser")

const homeWithBrowserPlugin = () => {
  const home = tempDir("home")
  const dest = join(home, "plugins", "browser")
  mkdirSync(dest, { recursive: true })
  cpSync(BROWSER_PLUGIN, dest, { recursive: true })
  return home
}

const makeFakeWebPageDriver = () => {
  const pages = new Map<string, WebPageInfo>()
  const requests: WebPageDriverRequest[] = []
  const layer = Layer.succeed(WebPageDriver)({
    drive: (request) =>
      Effect.sync(() => {
        requests.push(request)
        switch (request.kind) {
          case "list":
            return [...pages.values()].filter((page) => page.key.startsWith(request.prefix))
          case "close":
            pages.delete(request.key)
            return null
          case "open":
          case "navigate": {
            const info: WebPageInfo = {
              key: request.key,
              url: request.url,
              title: `Page ${request.url}`,
              sleeping: false,
            }
            pages.set(request.key, info)
            return { url: info.url, title: info.title }
          }
          case "read_text": {
            const page = pages.get(request.key)
            return { url: page?.url ?? "", title: page?.title ?? "", text: "Hello from page" }
          }
          case "snapshot": {
            const page = pages.get(request.key)
            return { url: page?.url ?? "", title: page?.title ?? "", snapshot: 'button [e1] "Go"' }
          }
          case "screenshot":
            return { data: "iVBORw0KGgo=", mimeType: "image/png" }
          case "console":
            return { url: pages.get(request.key)?.url ?? "", messages: [] }
          case "click":
          case "type":
          case "press": {
            const page = pages.get(request.key)
            return { url: page?.url ?? "", title: page?.title ?? "" }
          }
          case "evaluate":
            return { url: pages.get(request.key)?.url ?? "", result: 123 }
        }
      }),
  })
  return { layer, requests, pages }
}

const BROWSER_TOOLS = [
  "list_pages",
  "new_page",
  "navigate",
  "snapshot",
  "read_text",
  "screenshot",
  "console",
  "click",
  "type",
  "press",
  "evaluate",
]

// The plugin registers its tools one by one, so one of them present says nothing of the others.
const untilBrowserTools = (client: Client, expected: boolean) =>
  until(client["plugin.methods"]({}), (methods) => {
    const registered = new Set(methods.map(({ method }) => method))
    return BROWSER_TOOLS.every((tool) => registered.has(`browser.${tool}`) === expected)
  })

const startTurn = (client: Client) =>
  Effect.gen(function* () {
    const session = yield* client["session.create"]({ projectPath: "/p" })
    yield* client["session.sendMessage"]({
      sessionId: session.id,
      messageId: crypto.randomUUID(),
      text: "go",
    })
    yield* until(client["session.list"]({ projectPath: "/p" }), (sessions) =>
      sessions.some((s) => s.id === session.id && s.status === "working"),
    )
    return session.id
  })

const approvalOf = (client: Client, sessionId: string, count = 1) =>
  until(
    itemsOf(client, sessionId),
    (items) => items.filter((item) => item.type === "approval").length >= count,
  ).pipe(Effect.map((items) => items.filter((item) => item.type === "approval")[count - 1]!))

test("browser plugin exposes its 11 agent tools, asks site approval, opens browser/page view, persists Always allow, and respects agentTools setting, its instructions included", async () => {
  const starts: StartInput[] = []
  const fake = makeFakeWebPageDriver()
  const outcome = await withPluginServer(
    homeWithBrowserPlugin(),
    (client) =>
      Effect.gen(function* () {
        yield* untilBrowserTools(client, true)
        const s1 = yield* startTurn(client)
        const instructions = yield* client["plugin.agentInstructions"]({ sessionId: s1 })

        // Call browser.new_page -> asks approval in transcript
        const openCall = yield* client["plugin.callTool"]({
          method: "browser.new_page",
          args: { url: "https://example.com/app" },
          sessionId: s1,
        }).pipe(Effect.forkChild)

        const firstApproval = yield* approvalOf(client, s1, 1)
        yield* client["session.answerApproval"]({
          sessionId: s1,
          requestId: firstApproval.requestId,
          allow: true,
          choice: "always",
        })
        const opened = (yield* Fiber.join(openCall)) as { pageId: string; url: string }
        const subViews = yield* client["tab.listSubViews"]({ sessionId: s1 })
        const allowedSetting = yield* client["setting.get"]({ path: "browser.allowedSites" })

        // Removing the host from settings makes the next action ask again
        yield* client["setting.set"]({ path: "browser.allowedSites", value: [] })
        const readCall = yield* client["plugin.callTool"]({
          method: "browser.read_text",
          args: { pageId: opened.pageId },
          sessionId: s1,
        }).pipe(Effect.forkChild)
        const secondApproval = yield* approvalOf(client, s1, 2)
        yield* client["session.answerApproval"]({
          sessionId: s1,
          requestId: secondApproval.requestId,
          allow: false,
          choice: "deny",
        })
        const deniedRead = yield* Fiber.join(readCall).pipe(Effect.flip)

        // Turning agentTools off removes browser tools from the next session started
        yield* client["setting.set"]({ path: "browser.agentTools", value: false })
        yield* untilBrowserTools(client, false)
        const s2 = yield* startTurn(client)
        const instructionsOff = yield* client["plugin.agentInstructions"]({ sessionId: s2 })

        return {
          instructions,
          instructionsOff,
          s1,
          firstApproval,
          opened,
          subViews,
          allowedSetting,
          deniedRead,
        }
      }),
    {
      scripted: { starts },
      turns: [[running], [running]],
      webPageDriver: fake.layer,
    },
  )

  expect(starts[0]?.mcpServers?.[0]?.tools).toEqual(
    expect.arrayContaining(BROWSER_TOOLS.map((tool) => `browser_${tool}`)),
  )
  expect(outcome.instructions).toContain("## Browser\n\nPrefer ivin's browser_* tools")
  expect(outcome.instructionsOff).toBe(ivinInstructions)
  expect(outcome.firstApproval.asked?.title).toBe("Allow the agent on example.com?")
  expect(outcome.opened.url).toBe("https://example.com/app")
  expect(outcome.subViews.subViews).toEqual([
    {
      view: "browser/page",
      params: { url: "https://example.com/app", pageId: outcome.opened.pageId },
    },
  ])
  // The window shows the agent on the page until the session leaves this turn.
  expect(fake.requests.find((request) => request.kind === "open")).toMatchObject({
    allowedHosts: ["example.com"],
    agentTurn: { sessionId: outcome.s1, turn: 1 },
  })
  expect(outcome.allowedSetting).toEqual([{ host: "example.com" }])
  expect(outcome.deniedRead._tag).toBe("CallFailed")
  expect(starts[1]?.mcpServers?.[0]?.tools.filter((t) => t.startsWith("browser_"))).toEqual([])
})
