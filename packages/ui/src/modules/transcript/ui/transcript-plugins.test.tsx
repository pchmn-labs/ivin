import { RegistryContext, RegistryProvider } from "@effect/atom-react"
import type { AtomRegistry } from "effect/reactivity"
import { useContext, useEffect } from "react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { defineUi, type SlotName, type TranscriptRowFilter } from "@ivin/plugin-api/ui"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeAnnotationSlice } from "../../../core/fake-server/annotation.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { fakeTranscriptSlice } from "../../../core/fake-server/transcript.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import type { UiPluginEntry } from "../../plugin/atoms/activate-plugin.ts"
import { offsetInView } from "../adapters/transcript-rows.ts"
import { PAGE_SIZE } from "../atoms/get-items.ts"
import { jumpTargetOf } from "../atoms/jump-target.ts"
import { loadItemsBeforeAtom } from "../atoms/load-items-before.ts"
import { message, scrollEvent, scroller } from "../test-items.ts"
import { TranscriptView } from "./transcript-view.tsx"

const makeFakeServer = () => {
  const transcript = fakeTranscriptSlice()
  return composeFakeServer(
    fakeSessionSlice({ transcript: transcript.shared }),
    transcript,
    fakeSettingSlice(),
    fakeAnnotationSlice(),
    fakePluginSlice(),
  )
}

let registry!: AtomRegistry.AtomRegistry
function CaptureRegistry() {
  const context = useContext(RegistryContext)
  useEffect(() => {
    registry = context
  }, [context])
  return null
}

const view = (
  server: ReturnType<typeof makeFakeServer>,
  plugins: ReadonlyArray<UiPluginEntry>,
  { live = false, width = 800, height = 600 } = {},
) => (
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <CaptureRegistry />
    <div style={{ position: "relative", width, height }}>
      <PluginsProvider plugins={[...builtinPlugins, ...plugins]}>
        <TranscriptView sessionId="s1" live={live} />
      </PluginsProvider>
    </div>
  </RegistryProvider>
)

const items = (origin = Date.now()) => {
  let position = 0
  const base = (id: string) => ({ id, sessionId: "s1", position: position++, at: origin })
  return {
    user: (id: string, text = id): TranscriptItem => ({
      ...base(id),
      type: "message",
      role: "user",
      text,
      images: [],
      steer: false,
    }),
    text: (id: string, text = id): TranscriptItem => ({
      ...base(id),
      type: "message",
      role: "assistant",
      text,
      images: [],
      steer: false,
    }),
    call: (id: string, status: "running" | "done" | "error" = "done"): TranscriptItem => ({
      ...base(id),
      type: "tool_call",
      toolCallId: id,
      name: `tool-${id}`,
      kind: "command",
      input: { command: `command ${id}` },
      status,
      output: status === "running" ? null : `output ${id}`,
    }),
    thinking: (id: string, text: string, headsStep?: boolean): TranscriptItem => ({
      ...base(id),
      type: "thinking",
      text,
      ...(headsStep ? { headsStep } : {}),
    }),
    usage: (id: string): TranscriptItem => ({
      ...base(id),
      type: "usage",
      inputTokens: 100,
      outputTokens: 50,
      costUsd: null,
    }),
    folder: (id: string, path: string): TranscriptItem => ({
      ...base(id),
      type: "working_folder",
      path,
      inWorktree: false,
      branch: null,
      cause: "creation",
      worktreesIgnored: false,
    }),
  }
}

const filtering = (filter: TranscriptRowFilter): UiPluginEntry => ({
  manifest: { id: "test-filter" },
  activate: defineUi((ctx) => {
    ctx.transcript.addFilter(filter)
  }),
})

const foldedRows = () => document.querySelectorAll('[data-testid="folded-row"]')

test("a plugin's filter hides thinking rows and folds tool calls, and turning it off brings them back", async () => {
  const { user, call, thinking } = items()
  const server = makeFakeServer()
  server.seedItems("s1", [
    user("u1"),
    call("c1"),
    thinking("k1", "Weighing the options."),
    call("c2"),
  ])
  const hidesThinking = filtering((item) =>
    item.type === "thinking" ? "hide" : item.type === "tool_call" ? "fold" : "show",
  )
  const screen = await render(view(server, [hidesThinking], { live: true }))

  await vi.waitFor(() => expect(foldedRows()).toHaveLength(2))
  expect(page.getByTestId("thinking").query()).toBeNull()
  await expect.element(page.getByText("tool-c1").first()).toBeVisible()

  await screen.rerender(view(server, [], { live: true }))
  await expect.element(page.getByTestId("thinking")).toBeVisible()
  expect(foldedRows()).toHaveLength(0)
  await expect.element(page.getByText("tool-c2").first()).toBeVisible()
})

test("a step's browser calls say what they did, in its summary and in its rows", async () => {
  const { user, call } = items()
  const server = makeFakeServer()
  const named = (item: TranscriptItem, name: string, input: unknown): TranscriptItem =>
    item.type === "tool_call" ? { ...item, name, input, kind: "other" } : item
  server.seedItems("s1", [
    user("u1"),
    named(call("c1"), "mcp__ivin__browser_new_page", { url: "https://github.com/acme" }),
    named(call("c2"), "mcp__ivin__browser_snapshot", {}),
    named(call("c3", "error"), "mcp__ivin__browser_click", { ref: "e12" }),
    named(call("c4"), "mcp__other__browser_click", { ref: "e12" }),
  ])
  await render(view(server, [], { live: true }))

  await expect.element(page.getByText("Opened github.com")).toBeVisible()
  await expect.element(page.getByText("Read the page")).toBeVisible()
  await expect.element(page.getByText("mcp__other__browser_click")).toBeVisible()
  await expect
    .element(page.getByTestId("step-summary"))
    .toHaveTextContent("Using the browser · using a tool · 1 failed")
  expect(page.getByText(/mcp__ivin__/).query()).toBeNull()

  await expect.element(page.getByTestId("tool-status")).toHaveTextContent("failed")
  await page.getByText("Clicking").click()
  await expect.element(page.getByText("output c3")).toBeVisible()
})

test("turning a filter on and off keeps the first row in view where it was", async () => {
  const { user, text } = items()
  const server = makeFakeServer()
  const long = Array.from({ length: 8 }, (_, line) => `Line ${line} of the answer.`).join("\n\n")
  server.seedItems(
    "s1",
    Array.from({ length: 20 }, (_, turn) => [user(`u${turn}`), text(`a${turn}`, long)]).flat(),
  )
  const foldsAnswers = filtering((item) =>
    item.type === "message" && item.role === "assistant" ? "fold" : "show",
  )
  const screen = await render(view(server, []))
  await expect.element(page.getByText("u19", { exact: true })).toBeVisible()

  const scrolled = scrollEvent()
  scroller().dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }))
  scroller().scrollTop = scroller().scrollHeight / 4
  await scrolled
  // The first row whose top is in view: what the user reads must not move.
  const firstRowStartingInView = () =>
    [...scroller().querySelectorAll<HTMLElement>("[data-list-row]")].find(
      (row) => offsetInView(scroller(), row) >= 0,
    )!
  const staysPut = async (toggle: () => Promise<unknown>, done: () => void) => {
    const anchor = firstRowStartingInView()
    const offset = offsetInView(scroller(), anchor)
    await toggle()
    await vi.waitFor(done)
    expect(anchor.isConnected).toBe(true)
    expect(Math.abs(offsetInView(scroller(), anchor) - offset)).toBeLessThan(1)
  }

  await staysPut(
    () => screen.rerender(view(server, [foldsAnswers])),
    () => expect(foldedRows().length).toBeGreaterThan(0),
  )
  await staysPut(
    () => screen.rerender(view(server, [])),
    () => expect(foldedRows()).toHaveLength(0),
  )
})

test("a filter turned on and off while a message streams does not mount the message again", async () => {
  const { user, text, call } = items()
  const server = makeFakeServer()
  server.seedItems("s1", [user("u1"), call("c1")])
  const foldsPrompts = filtering((item) =>
    item.type === "message" && item.role === "user" ? "fold" : "show",
  )
  const screen = await render(view(server, [], { live: true }))
  await expect.element(page.getByText("tool-c1")).toBeVisible()

  const sentence = text("t1")
  server.pushChange({
    type: "delta",
    sessionId: "s1",
    itemId: sentence.id,
    position: sentence.position,
    kind: "message",
    text: "Streaming",
  })
  await expect.element(page.getByText("Streaming", { exact: true })).toBeVisible()
  const streaming = page.getByText("Streaming", { exact: true }).element()

  await screen.rerender(view(server, [foldsPrompts], { live: true }))
  await vi.waitFor(() => expect(foldedRows()).toHaveLength(1))
  expect(streaming.isConnected).toBe(true)

  await screen.rerender(view(server, [], { live: true }))
  await vi.waitFor(() => expect(foldedRows()).toHaveLength(0))
  expect(streaming.isConnected).toBe(true)
})

test("hiding the thought that heads a step keeps the steps and the running call where they were", async () => {
  const { user, call, thinking } = items()
  const server = makeFakeServer()
  server.seedItems("s1", [
    user("u1"),
    call("c1"),
    thinking("k1", "**Checking the tests**\nThen run them.", true),
    call("c2", "running"),
  ])
  const hidesThinking = filtering((item) => (item.type === "thinking" ? "hide" : "show"))
  const screen = await render(view(server, [], { live: true }))
  await expect.element(page.getByText("tool-c2")).toBeVisible()
  const running = page.getByText("tool-c2").element()
  const steps = () => page.getByTestId("turn-step").all().length
  const stepsBefore = steps()

  await screen.rerender(view(server, [hidesThinking], { live: true }))
  await expect.element(page.getByTestId("thought-heading")).not.toBeInTheDocument()
  expect(running.isConnected).toBe(true)
  expect(steps()).toBe(stepsBefore)
})

test("a jump to an item a filter hides is dropped, so the transcript can trim again", async () => {
  const { user, text } = items()
  const server = makeFakeServer()
  server.seedItems("s1", [user("u1"), text("a1"), user("u2"), text("a2")])
  const hidesPrompts = filtering((item) =>
    item.type === "message" && item.role === "user" ? "hide" : "show",
  )
  await render(view(server, [hidesPrompts]))
  await expect.element(page.getByText("a2", { exact: true })).toBeVisible()

  registry.set(jumpTargetOf("s1"), { itemId: "u1" })
  await vi.waitFor(() => expect(registry.get(jumpTargetOf("s1"))).toBeNull())
})

const SLOTS = [
  "transcript.top",
  "transcript.bottom",
  "transcript.start",
  "transcript.end",
  "transcript.left",
  "transcript.right",
] as const satisfies ReadonlyArray<SlotName>

const addingToEverySlot: UiPluginEntry = {
  manifest: { id: "test-slots" },
  activate: defineUi((ctx) => {
    for (const slot of SLOTS) {
      ctx.slots.add(slot, ({ sessionId }) => (
        <button type="button">{`${slot} of ${sessionId}`}</button>
      ))
    }
  }),
}

test("each transcript slot draws a plugin's contribution in its place", async () => {
  const server = makeFakeServer()
  server.seedItems(
    "s1",
    Array.from({ length: 10 }, (_, i) => message(i)),
  )
  await render(view(server, [addingToEverySlot]))
  await expect.element(page.getByText("message 9", { exact: true })).toBeVisible()

  const contribution = (slot: string) => page.getByText(`${slot} of s1`).element()
  for (const slot of SLOTS)
    await expect.element(page.getByText(`${slot} of s1`)).toBeInTheDocument()
  const list = page.getByTestId("transcript").element()
  expect(list.contains(contribution("transcript.top"))).toBe(false)
  expect(list.contains(contribution("transcript.bottom"))).toBe(false)
  expect(list.contains(contribution("transcript.start"))).toBe(true)
  expect(list.contains(contribution("transcript.end"))).toBe(true)
  const position = (slot: string) =>
    contribution(slot).compareDocumentPosition(
      page.getByText("message 0", { exact: true }).element(),
    )
  expect(position("transcript.start") & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(position("transcript.end") & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  expect(
    contribution("transcript.left").closest('[data-testid="transcript-side-left"]'),
  ).not.toBeNull()
  expect(contribution("transcript.right").closest('[data-testid="transcript-side"]')).not.toBeNull()
})

test("transcript.start shows only once the oldest page is loaded", async () => {
  const server = makeFakeServer()
  const total = PAGE_SIZE * 2
  server.seedItems(
    "s1",
    Array.from({ length: total }, (_, i) => message(i)),
  )
  await render(view(server, [addingToEverySlot]))
  await expect.element(page.getByText(`message ${total - 1}`, { exact: true })).toBeVisible()
  expect(page.getByText("transcript.start of s1").query()).toBeNull()

  registry.mount(loadItemsBeforeAtom)
  registry.set(loadItemsBeforeAtom, "s1")
  await expect.element(page.getByText("transcript.start of s1")).toBeInTheDocument()
})

const addingToLeftLane: UiPluginEntry = {
  manifest: { id: "test-lane" },
  activate: defineUi((ctx) => {
    ctx.slots.add("transcript.left", () => <button type="button">Lane button</button>)
  }),
}

const opacity = (element: Element) => Number(getComputedStyle(element).opacity)

test("a lane shows a dot at rest and opens on hover and on keyboard focus", async () => {
  const server = makeFakeServer()
  server.seedItems(
    "s1",
    Array.from({ length: 10 }, (_, i) => message(i)),
  )
  await render(view(server, [addingToLeftLane]))
  const lane = page.getByTestId("transcript-side-left")
  const button = page.getByRole("button", { name: "Lane button" })
  const dot = () => lane.element().querySelector(".iv-transcript-side__dot")!
  await expect.element(button).toBeInTheDocument()
  await vi.waitFor(() => {
    expect(opacity(button.element())).toBe(0)
    expect(opacity(dot())).toBe(1)
  })

  const box = lane.element().parentElement!.getBoundingClientRect()
  lane.element().parentElement!.parentElement!.dispatchEvent(
    new PointerEvent("pointermove", {
      clientX: box.left + 4,
      clientY: box.top + 20,
      bubbles: true,
    }),
  )
  await expect.element(lane).toHaveAttribute("data-revealed", "true")
  await vi.waitFor(() => expect(opacity(button.element())).toBe(1))
  lane.element().parentElement!.parentElement!.dispatchEvent(new PointerEvent("pointerleave"))
  await expect.element(lane).not.toHaveAttribute("data-revealed")
  await vi.waitFor(() => expect(opacity(button.element())).toBe(0))

  page.getByTestId("transcript").element().focus()
  await userEvent.keyboard("{Tab}")
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(button.element())
    expect(opacity(button.element())).toBe(1)
  })
})

test("a throwing filter is turned off and does not leave earlier items hidden", async () => {
  const { user, text } = items()
  const server = makeFakeServer()
  server.seedItems("s1", [user("u1", "First prompt"), text("a1", "First answer")])
  const throwsOnSecond = filtering((item) => {
    if (item.id === "u1") return "hide"
    throw new Error("filter boom")
  })
  await render(view(server, [throwsOnSecond]))
  await expect.element(page.getByText("First prompt", { exact: true })).toBeVisible()
  await expect.element(page.getByText("First answer", { exact: true })).toBeVisible()
})

test("hiding every drawable work item unmounts the turn work row even when usage is present", async () => {
  const { user, call, usage, text } = items()
  const server = makeFakeServer()
  server.seedItems("s1", [user("u1"), call("c1"), usage("g1"), call("c2"), text("a1", "Done")])
  const hidesCalls = filtering((item) => (item.type === "tool_call" ? "hide" : "show"))
  await render(view(server, [hidesCalls]))
  await expect.element(page.getByText("Done", { exact: true })).toBeVisible()
  expect(page.getByTestId("transcript-work").query()).toBeNull()
})

test("a filter applies to the initial working folder lifted into the transcript header", async () => {
  const { folder, user, text } = items()
  const server = makeFakeServer()
  server.seedItems("s1", [folder("f1", "/tmp/worktree"), user("u1"), text("a1", "Hello")])
  const hidesFolder = filtering((item) => (item.type === "working_folder" ? "hide" : "show"))
  const foldsFolder = filtering((item) => (item.type === "working_folder" ? "fold" : "show"))
  const screen = await render(view(server, [hidesFolder]))
  await expect.element(page.getByText("Hello", { exact: true })).toBeVisible()
  expect(page.getByText("/tmp/worktree").query()).toBeNull()

  await screen.rerender(view(server, [foldsFolder]))
  await vi.waitFor(() => expect(foldedRows()).toHaveLength(1))
})
