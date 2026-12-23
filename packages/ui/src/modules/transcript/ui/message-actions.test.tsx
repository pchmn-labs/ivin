import { RegistryProvider } from "@effect/atom-react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { defineUi, type TranscriptMessage } from "@ivin/plugin-api/ui"
import { afterEach, expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeAnnotationSlice } from "../../../core/fake-server/annotation.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { fakeTranscriptSlice } from "../../../core/fake-server/transcript.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { notificationManager } from "../../../core/components/notification/notification-manager.ts"

// The pins plugin adds its own actions, which these tests of the host's menus leave out.
const hostPlugins = builtinPlugins.filter(
  ({ manifest }) => manifest.id !== "pins" && manifest.id !== "quotes",
)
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

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const show = async (
  items: ReadonlyArray<TranscriptItem>,
  plugins: ReadonlyArray<UiPluginEntry> = [],
  live = false,
) => {
  const transcript = fakeTranscriptSlice()
  const server = composeFakeServer(
    fakeSessionSlice({ transcript: transcript.shared }),
    transcript,
    fakeSettingSlice(),
    fakeAnnotationSlice(),
    fakePluginSlice(),
  )
  server.seedItems("s1", items)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ position: "relative", height: 600 }}>
        <PluginsProvider plugins={[...hostPlugins, ...plugins]}>
          <TranscriptView sessionId="s1" live={live} />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )
  await expect.element(rows().first()).toBeInTheDocument()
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

test("Copy puts the text the user reads on the clipboard, and rich text with the images where their markers were", async () => {
  const written: Array<{ text: string; html: string }> = []
  vi.spyOn(navigator.clipboard, "write").mockImplementation(async ([item]) => {
    const read = async (type: string) => (await item!.getType(type)).text()
    written.push({ text: await read("text/plain"), html: await read("text/html") })
  })
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array([104, 105]))),
  )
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

  await expect
    .poll(() => written)
    .toEqual([
      {
        text: "question 0",
        html: '<div style="white-space: pre-wrap">question 0<br><img src="data:image/png;base64,aGk=" alt="[Image #1]"></div>',
      },
    ])
})

test("an image that cannot be read is left out of the copy, which says so", async () => {
  const written: Array<string> = []
  vi.spyOn(navigator.clipboard, "write").mockImplementation(async ([item]) => {
    written.push(await (await item!.getType("text/html")).text())
  })
  const add = vi.spyOn(notificationManager, "add").mockReturnValue("n")
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 404 })),
  )
  await show([
    {
      ...userMessage(0),
      text: "see [Image #1]",
      images: [{ id: "i1", number: 1, mediaType: "image/png" }],
    } as TranscriptItem,
  ])

  await page.getByRole("button", { name: "Copy" }).first().click()

  await vi.waitFor(() => expect(add).toHaveBeenCalledOnce())
  expect(add.mock.calls[0]![0]).toMatchObject({
    description: "Copied without one image, which could not be read.",
  })
  expect(written).toEqual(['<div style="white-space: pre-wrap">see </div>'])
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

test("three actions show three buttons", async () => {
  const plugins = ["A", "B"].map((title) => messagePlugin(title, title))
  await show([userMessage(0)], plugins)

  const row = rows()
  await expect.element(row.getByRole("button")).toHaveLength(3)
  await expect.element(row.getByRole("button", { name: "More actions" })).not.toBeInTheDocument()
})

test("four actions show two buttons and a menu that holds the other two", async () => {
  const plugins = ["A", "B", "C"].map((title) => messagePlugin(title, title))
  await show([userMessage(0)], plugins)

  const row = rows()
  await expect.element(row.getByRole("button")).toHaveLength(3)
  await expect.element(row.getByRole("button", { name: "B" })).not.toBeInTheDocument()
  await row.getByRole("button", { name: "More actions" }).click()
  await expect.element(page.getByRole("menuitem", { name: "B" })).toBeVisible()
  await expect.element(page.getByRole("menuitem", { name: "C" })).toBeVisible()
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
