import { RegistryProvider } from "@effect/atom-react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { defineUi, type TranscriptSelection } from "@ivin/plugin-api/ui"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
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

// The pins plugin adds its own actions, which these tests of the host's menus leave out.
const hostPlugins = builtinPlugins.filter(
  ({ manifest }) => manifest.id !== "pins" && manifest.id !== "quotes",
)
import type { UiPluginEntry } from "../../plugin/atoms/activate-plugin.ts"
import { message, scroller, toolCall, userMessage } from "../test-items.ts"
import { TranscriptView } from "./transcript-view.tsx"

const pinPlugin = (
  id: string,
  title: string,
  run: (selection: TranscriptSelection) => unknown,
): UiPluginEntry => ({
  manifest: { id },
  activate: defineUi((ctx) =>
    ctx.transcriptActions.add({ on: "selection", title, icon: "pin", run }),
  ),
})

const show = async (
  items: ReadonlyArray<TranscriptItem>,
  plugins: ReadonlyArray<UiPluginEntry>,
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
      <p>Outside the transcript</p>
      <div style={{ position: "relative", height: 400 }}>
        <PluginsProvider plugins={[...hostPlugins, ...plugins]}>
          <TranscriptView sessionId="s1" live={live} />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )
  const last = items.at(-1)!
  const shown = last.type === "tool_call" ? `command ${last.position}` : textOf(last)
  await expect.element(page.getByText(shown, { exact: true })).toBeVisible()
  return server
}

const textOf = (item: TranscriptItem) => (item.type === "message" ? item.text.split("\n")[0]! : "")

const textNode = (text: string) => {
  const element = page.getByText(text, { exact: true }).element()
  return element.firstChild!
}

// What a drag from one text to another leaves: the press, the selection, the release.
const select = (from: string, fromOffset: number, to: string, toOffset: number) => {
  const start = textNode(from)
  start.parentElement!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }))
  document.getSelection()!.setBaseAndExtent(start, fromOffset, textNode(to), toOffset)
  window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }))
}

const menu = () => page.getByRole("toolbar", { name: "Actions on the selected text" })

const recorder = () => {
  const got: Array<TranscriptSelection> = []
  return { got, plugin: pinPlugin("pins", "Pin", (selection) => void got.push(selection)) }
}

test("an action receives the text and the item of a selection inside one user message", async () => {
  const { got, plugin } = recorder()
  await show([userMessage(0), message(1, "the answer")], [plugin])

  select("question 0", 0, "question 0", 8)
  await page.getByRole("button", { name: "Pin" }).click()

  expect(got).toEqual([
    {
      sessionId: "s1",
      text: "question",
      itemIds: ["m0"],
      parts: [{ itemId: "m0", position: 0, role: "user", start: 0, end: 8, text: "question" }],
    },
  ])
  await expect.element(menu()).not.toBeInTheDocument()
})

test("an action receives the item of a selection inside one agent answer", async () => {
  const { got, plugin } = recorder()
  await show([userMessage(0), message(1, "the agent's answer")], [plugin])

  select("the agent's answer", 4, "the agent's answer", 11)
  await page.getByRole("button", { name: "Pin" }).click()

  expect(got).toEqual([
    {
      sessionId: "s1",
      text: "agent's",
      itemIds: ["m1"],
      parts: [{ itemId: "m1", position: 1, role: "assistant", start: 4, end: 11, text: "agent's" }],
    },
  ])
})

test("a selection across a user message and the answer under it covers both items, in order", async () => {
  const { got, plugin } = recorder()
  await show([userMessage(0), message(1, "the answer")], [plugin])

  // Dragged upward: the items still come in the transcript's order.
  select("the answer", 3, "question 0", 0)
  await page.getByRole("button", { name: "Pin" }).click()

  expect(got[0]!.itemIds).toEqual(["m0", "m1"])
  expect(got[0]!.text).toContain("question 0")
  expect(got[0]!.text).toContain("the")
})

test("no menu shows for a selection outside the transcript or an empty one", async () => {
  await show([userMessage(0), message(1, "the answer")], [recorder().plugin])

  select("Outside the transcript", 0, "Outside the transcript", 7)
  select("question 0", 2, "question 0", 2)
  select("the answer", 0, "Outside the transcript", 7)
  await expect.element(page.getByText("question 0", { exact: true })).toBeVisible()
  expect(menu().query()).toBeNull()
})

test("no menu shows with no action added", async () => {
  await show([userMessage(0), message(1, "the answer")], [])

  select("question 0", 0, "question 0", 8)
  await expect.element(page.getByText("question 0", { exact: true })).toBeVisible()
  expect(menu().query()).toBeNull()
})

test("two plugins' actions show in one menu, in the order they were added", async () => {
  await show(
    [userMessage(0), message(1, "the answer")],
    [recorder().plugin, pinPlugin("quotes", "Quote", () => undefined)],
  )

  select("question 0", 0, "question 0", 8)
  await expect.element(menu()).toBeVisible()
  const titles = menu()
    .getByRole("button")
    .elements()
    .map((button) => button.textContent)
  expect(titles).toEqual(["Pin", "Quote"])
})

test("an action that throws is written to its plugin's log and the menu closes", async () => {
  const server = await show(
    [userMessage(0), message(1, "the answer")],
    [
      pinPlugin("broken", "Pin", () => {
        throw new Error("no pins today")
      }),
    ],
  )

  select("question 0", 0, "question 0", 8)
  await page.getByRole("button", { name: "Pin" }).click()

  await expect.element(menu()).not.toBeInTheDocument()
  await expect
    .poll(() => server.pluginFailures.map((failure) => [failure.id, failure.reason]))
    .toEqual([["broken", 'Its transcript action "Pin" threw: no pins today']])
})

test("Escape closes the menu, and a new selection opens it again", async () => {
  await show([userMessage(0), message(1, "the answer")], [recorder().plugin])

  select("question 0", 0, "question 0", 8)
  await expect.element(menu()).toBeVisible()
  await userEvent.keyboard("{Escape}")
  await expect.element(menu()).not.toBeInTheDocument()

  select("the answer", 0, "the answer", 3)
  await expect.element(menu()).toBeVisible()
})

test("the menu is reached with Tab and its actions with the arrow keys", async () => {
  const { got, plugin } = recorder()
  await show(
    [userMessage(0), message(1, "the answer")],
    [pinPlugin("quotes", "Quote", () => undefined), plugin],
  )

  select("question 0", 0, "question 0", 8)
  await expect.element(menu()).toBeVisible()
  for (let tabs = 0; tabs < 20 && !menu().element().contains(document.activeElement); tabs++)
    await userEvent.tab()
  await expect.element(page.getByRole("button", { name: "Quote" })).toHaveFocus()
  await userEvent.keyboard("{ArrowDown}{Enter}")

  expect(got.map((selection) => selection.itemIds)).toEqual([["m0"]])
})

const selectionChanged = () =>
  new Promise<void>((resolve) =>
    document.addEventListener("selectionchange", () => resolve(), { once: true }),
  )

test("a selection dragged over many rows keeps every item and its text", async () => {
  const { got, plugin } = recorder()
  const tall = (n: number) =>
    message(n, [`message ${n}`, ...Array.from({ length: 12 }, (_, i) => `line ${i}`)].join("\n\n"))
  const items = Array.from({ length: 15 }, (_, i) => [userMessage(2 * i), tall(2 * i + 1)]).flat()
  await show(items, [plugin])
  // A wheel turn stops the list from following its end.
  scroller().dispatchEvent(new WheelEvent("wheel", { deltaY: -250 }))
  await vi.waitFor(() => {
    scroller().scrollTop = 0
    expect(page.getByText("question 0", { exact: true }).query()).not.toBeNull()
  })

  const first = textNode("question 0")
  first.parentElement!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }))
  let changed = selectionChanged()
  document.getSelection()!.setBaseAndExtent(first, 0, textNode("message 1"), 3)
  await changed
  // As the browser scrolls while the pointer drags below the list, the selection grows row by row.
  for (let i = 3; i < 30; i += 2) {
    const row = page.getByText(`message ${i}`, { exact: true })
    await vi.waitFor(() => {
      if (row.query() !== null) return
      scroller().scrollTop += 200
      throw new Error(`message ${i} is not drawn yet`)
    })
    changed = selectionChanged()
    document.getSelection()!.extend(textNode(`message ${i}`), 3)
    await changed
  }
  window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }))
  await page.getByRole("button", { name: "Pin" }).click()

  expect(got[0]!.itemIds).toEqual(items.map((item) => item.id))
  expect(got[0]!.text).toMatch(/^question 0\n+message 1/)
})

test("in a running turn, a selection names the agent's sentence and the tool call it covers, and the menu stays while the turn redraws", async () => {
  const { got, plugin } = recorder()
  const server = await show(
    [userMessage(0), message(1, "Looking at the code"), toolCall(2)],
    [plugin],
    true,
  )

  select("Looking at the code", 8, "command 2", 7)
  await expect.element(menu()).toBeVisible()
  server.pushItem(toolCall(3))
  server.pushItem(message(1, "Looking at the code again"))
  await expect.element(page.getByText("command 3")).toBeVisible()
  await page.getByRole("button", { name: "Pin" }).click()

  expect(got[0]!.itemIds).toEqual(["m1", "m2"])
})
