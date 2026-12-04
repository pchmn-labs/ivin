import { RegistryProvider } from "@effect/atom-react"
import { defaultSettings } from "@ivin/contracts/setting"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { defineUi, type TranscriptMessage } from "@ivin/plugin-api/ui"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import type { UiPluginEntry } from "../../plugin/atoms/activate-plugin.ts"
import { message, toolCall, userMessage } from "../test-items.ts"
import { TranscriptView } from "./transcript-view.tsx"

const messagePlugin = (
  id: string,
  title: string,
  run: (message: TranscriptMessage) => unknown = () => undefined,
  role?: "user" | "assistant",
): UiPluginEntry => ({
  manifest: { id },
  activate: defineUi((ctx) =>
    ctx.transcriptActions.add({
      on: "message",
      title,
      icon: "pin",
      run,
      ...(role !== undefined && { role }),
    }),
  ),
})

const rows = () => page.getByTestId("message-actions")

const show = async (
  items: ReadonlyArray<TranscriptItem>,
  plugins: ReadonlyArray<UiPluginEntry> = [],
  live = false,
  messageActions: "inline" | "floating" = "inline",
) => {
  const server = makeFakeServer()
  server.seedItems("s1", items)
  server.setUserSettings({
    settings: { ...defaultSettings, transcript: { ...defaultSettings.transcript, messageActions } },
    problem: null,
  })
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ position: "relative", height: 600 }}>
        <PluginsProvider plugins={[...builtinPlugins, ...plugins]}>
          <TranscriptView sessionId="s1" live={live} />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )
  await expect.element(rows().first()).toBeInTheDocument()
  await expect
    .poll(() => document.querySelector(".iv-transcript")?.getAttribute("data-message-actions"))
    .toBe(messageActions)
  return server
}

const turn = [
  userMessage(0),
  message(1, "let me look"),
  toolCall(2),
  message(3, "the answer"),
] satisfies ReadonlyArray<TranscriptItem>

const rowOf = (text: string) => page.getByTestId("transcript-item").filter({ hasText: text })

test("a user message and the final answer of an ended turn have a row, a sentence inside the work has none", async () => {
  await show(turn)

  await expect.element(rows()).toHaveLength(2)
  await expect.element(rowOf("question 0").getByTestId("message-actions")).toBeInTheDocument()
  await expect.element(rowOf("the answer").getByTestId("message-actions")).toBeInTheDocument()
})

test("a turn that still runs has no row under its answer", async () => {
  await show(turn, [], true)

  await expect.element(rows()).toHaveLength(1)
  await expect.element(rowOf("question 0").getByTestId("message-actions")).toBeInTheDocument()
})

test("Copy puts the text the user reads on the clipboard, without image markers", async () => {
  const written: Array<string> = []
  vi.spyOn(navigator.clipboard, "writeText").mockImplementation((text) => {
    written.push(text)
    return Promise.resolve()
  })
  await show([
    {
      ...userMessage(0),
      text: "question 0\n[Image #1]",
      images: [{ id: "i1", number: 1, mediaType: "image/png" }],
    } as TranscriptItem,
    toolCall(1),
    message(2, "the answer"),
  ])

  await page.getByRole("button", { name: "Copy" }).first().click()

  expect(written).toEqual(["question 0"])
})

test("a plugin's action receives the session and the message item", async () => {
  const got: Array<TranscriptMessage> = []
  await show(turn, [messagePlugin("pins", "Pin", (target) => void got.push(target))])

  await rowOf("the answer").getByRole("button", { name: "Pin" }).click()

  expect(got.map((target) => [target.sessionId, target.item.id, target.item.role])).toEqual([
    ["s1", "m3", "assistant"],
  ])
})

test("an action limited to a role shows only under that role's messages", async () => {
  await show(turn, [messagePlugin("pins", "Pin", () => undefined, "user")])

  await expect.element(page.getByRole("button", { name: "Pin" })).toHaveLength(1)
  await expect.element(rowOf("question 0").getByRole("button", { name: "Pin" })).toBeInTheDocument()
})

test("five actions show four buttons and a menu that holds the fifth", async () => {
  const plugins = ["A", "B", "C", "D"].map((title) => messagePlugin(title, title))
  await show([userMessage(0)], plugins)

  const row = rows()
  await expect.element(row.getByRole("button")).toHaveLength(5)
  await expect.element(row.getByRole("button", { name: "D" })).not.toBeInTheDocument()
  await row.getByRole("button", { name: "More actions" }).click()
  await expect.element(page.getByRole("menuitem", { name: "D" })).toBeVisible()
})

test("an action that throws is written to its plugin's log", async () => {
  const server = await show(turn, [
    messagePlugin("broken", "Pin", () => {
      throw new Error("no pins today")
    }),
  ])

  await rowOf("question 0").getByRole("button", { name: "Pin" }).click()

  await expect
    .poll(() => server.pluginFailures.map((failure) => [failure.id, failure.reason]))
    .toEqual([["broken", 'Its transcript action "Pin" threw: no pins today']])
})

test("floating rows of actions take no room under their message", async () => {
  await show(turn, [], false, "floating")

  for (const text of ["question 0", "the answer"]) {
    const item = rowOf(text).element()
    const content = item.firstElementChild!.getBoundingClientRect().height
    // The item's 8px padding above, and 8px below a user message or 12px below an answer.
    expect(item.getBoundingClientRect().height).toBe(content + (text === "the answer" ? 20 : 16))
  }
})

test("the floating row under the last answer stays clear of the list's bottom fade", async () => {
  const turns = Array.from({ length: 12 }, (_, t) => [
    userMessage(4 * t),
    message(4 * t + 1, "let me look"),
    toolCall(4 * t + 2),
    message(4 * t + 3, `answer ${t}`),
  ]).flat()
  await show(turns, [], false, "floating")
  await expect.element(page.getByText("answer 11", { exact: true })).toBeVisible()
  const list = page.getByTestId("transcript").element().getBoundingClientRect()
  const row = rowOf("answer 11").getByTestId("message-actions").element().getBoundingClientRect()

  // The list's mask fades its last 8px.
  expect(row.bottom).toBeLessThanOrEqual(list.bottom - 8)
})
