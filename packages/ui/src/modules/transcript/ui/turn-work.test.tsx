import { RegistryProvider } from "@effect/atom-react"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { defaultSettings } from "@ivin/contracts/setting"
import type { ToolKind, TranscriptItem } from "@ivin/contracts/transcript"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeAnnotationSlice } from "../../../core/fake-server/annotation.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { fakeTranscriptSlice } from "../../../core/fake-server/transcript.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { stopAskedAtOf } from "../../session/atoms/stop-asked-at.ts"
import { PromptBubble } from "./turn-work.tsx"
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

const items = (origin = 0) => {
  let position = 0
  const base = (id: string) => ({
    id,
    sessionId: "s1",
    position: position++,
    at: origin + position * 1000,
  })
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
    call: (
      id: string,
      kind: ToolKind = "command",
      status: "running" | "done" | "error" = "done",
    ): TranscriptItem => ({
      ...base(id),
      type: "tool_call",
      toolCallId: id,
      name: `tool-${id}`,
      kind,
      input: { command: `command ${id}` },
      status,
      output: status === "running" ? null : `output ${id}`,
    }),
    interruption: (id: string): TranscriptItem => ({ ...base(id), type: "interruption" }),
    thinking: (id: string, text: string, headsStep = true): TranscriptItem => ({
      ...base(id),
      type: "thinking",
      text,
      ...(headsStep ? { headsStep } : {}),
    }),
  }
}

const view = (
  server: ReturnType<typeof makeFakeServer>,
  { sessionId = "s1", live = false, height = 600 } = {},
) => (
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <div style={{ height }}>
      <PluginsProvider plugins={builtinPlugins}>
        <TranscriptView sessionId={sessionId} live={live} />
      </PluginsProvider>
    </div>
  </RegistryProvider>
)

const mount = async (seeded: TranscriptItem[], live = false, height = 600) => {
  const server = makeFakeServer()
  server.seedItems("s1", seeded)
  await render(view(server, { live, height }))
  return server
}

const toolRows = () => document.querySelectorAll('[data-testid="turn"] [data-testid="tool-output"]')
const turnLine = () => page.getByTestId("turn-line")

test("while the turn runs, a sentence streamed after the last call heads a step and never shows as the answer", async () => {
  const { user, text, call } = items(Date.now())
  const server = await mount([user("u1", "fix it"), text("t1", "Looking"), call("c1")], true)
  await expect.element(page.getByText("tool-c1")).toBeVisible()
  const outsideTurn: string[] = []
  // Only the rows outside a turn's work carry `data-row-id`.
  const observer = new MutationObserver(() => {
    for (const row of document.querySelectorAll("[data-row-id]")) {
      if (row.textContent?.includes("Running")) outsideTurn.push(row.getAttribute("data-row-id")!)
    }
  })
  observer.observe(document.body, { childList: true, subtree: true, characterData: true })

  const sentence = text("t2", "Running the tests")
  server.pushChange({
    type: "delta",
    sessionId: "s1",
    itemId: sentence.id,
    position: sentence.position,
    kind: "message",
    text: "Running",
  })
  await expect.element(page.getByText("Running", { exact: true })).toBeVisible()
  server.pushItem(sentence)
  await expect.element(page.getByText("Running the tests")).toBeVisible()
  const steps = page.getByTestId("turn-step")
  await expect.element(steps.nth(1)).toHaveTextContent("Running the tests")
  expect(steps.nth(1).element().querySelector('[data-testid="step-summary"]')).toBeNull()
  await expect
    .element(page.getByTestId("step-summary").nth(0))
    .toHaveAttribute("aria-expanded", "false")

  server.pushItem(call("c2", "command", "running"))
  await expect.element(page.getByText("tool-c2")).toBeVisible()
  await vi.waitFor(() => {
    const step = steps.nth(1).element()
    expect(step.textContent).toContain("tool-c2")
  })
  observer.disconnect()
  expect(outsideTurn).toEqual([])
})

const stepDotOpacity = () =>
  getComputedStyle(page.getByTestId("turn-step").nth(0).element(), "::before").opacity

test("a running turn's step line shows only on hover by default", async () => {
  const { user, text, call } = items(Date.now())
  await mount([user("u1"), text("t1", "Looking"), call("c1", "command", "running")], true)
  await expect.element(page.getByText("tool-c1")).toBeVisible()
  await userEvent.unhover(page.getByTestId("turn"))
  await expect.poll(stepDotOpacity).toBe("0")
  await userEvent.hover(page.getByTestId("turn"))
  await expect.poll(stepDotOpacity).toBe("1")
})

test("a running turn's step line shows at all times when the setting says Always", async () => {
  const { user, text, call } = items(Date.now())
  const server = makeFakeServer()
  server.seedItems("s1", [user("u1"), text("t1", "Looking"), call("c1", "command", "running")])
  server.setUserSettings({
    settings: {
      ...defaultSettings,
      transcript: { ...defaultSettings.transcript, stepLine: "always" },
    },
    problem: null,
  })
  await render(view(server, { live: true }))
  await expect.element(page.getByText("tool-c1")).toBeVisible()
  await userEvent.unhover(page.getByTestId("turn"))
  await expect.poll(stepDotOpacity).toBe("1")
})

test("when the turn ends, the text after its last call leaves the steps and becomes the answer", async () => {
  const { user, text, call } = items()
  const server = makeFakeServer()
  server.seedItems("s1", [user("u1", "fix it"), call("c1"), text("a", "Fixed it")])
  const screen = await render(view(server, { live: true }))
  await expect.element(page.getByTestId("turn-step").nth(1)).toHaveTextContent("Fixed it")

  await screen.rerender(view(server))
  await expect.element(turnLine()).toHaveAttribute("aria-expanded", "false")
  await expect.element(turnLine()).toHaveTextContent("Worked for 2s · 1 tool call")
  await expect.element(page.getByText("Fixed it")).toBeVisible()
  expect(page.getByText("Fixed it").element().closest('[data-testid="turn"]')).toBeNull()
})

test("a finished turn opens its steps folded, but for a subagent call", async () => {
  const { user, text, call } = items()
  await mount([
    user("u1"),
    text("t1", "First"),
    ...["c1", "c2", "c3", "c4"].map((id) => call(id)),
    call("c5", "agent"),
    text("t2", "Second"),
    call("c6"),
    call("c7", "read", "error"),
    call("c8"),
    call("c9"),
    text("a", "Done"),
  ])

  await turnLine().click()

  await expect.element(page.getByText("tool-c5")).toBeVisible()
  expect(toolRows()).toHaveLength(1)
  await page.getByTestId("step-summary").nth(0).click()
  expect(toolRows()).toHaveLength(5)
})

test("the keyboard folds and unfolds the turn line and a step summary", async () => {
  const { user, text, call } = items()
  await mount([user("u1"), text("t1", "Step"), call("c1"), text("a", "Done")])

  await expect.element(turnLine()).toBeVisible()
  ;(turnLine().element() as HTMLElement).focus()
  await userEvent.keyboard("{Enter}")
  await expect.element(turnLine()).toHaveAttribute("aria-expanded", "true")
  await expect.element(page.getByTestId("step-summary")).toHaveAttribute("aria-expanded", "false")
  expect(toolRows()).toHaveLength(0)

  await userEvent.tab()
  await expect.element(page.getByTestId("step-summary")).toHaveFocus()
  await userEvent.keyboard(" ")
  await expect.element(page.getByTestId("step-summary")).toHaveAttribute("aria-expanded", "true")
  await expect.element(page.getByText("tool-c1")).toBeVisible()
  await userEvent.keyboard(" ")
  await expect.element(page.getByTestId("step-summary")).toHaveAttribute("aria-expanded", "false")
  expect(toolRows()).toHaveLength(0)

  ;(turnLine().element() as HTMLElement).focus()
  await userEvent.keyboard(" ")
  await expect.element(turnLine()).toHaveAttribute("aria-expanded", "false")
})

test("unfolding the last turn does not scroll the transcript", async () => {
  const { user, text, call } = items()
  const turns = Array.from({ length: 6 }, (_, t) => [
    user(`u${t}`),
    text(`t${t}`, `Step ${t}`),
    ...Array.from({ length: 6 }, (_, c) => call(`c${t}-${c}`)),
    text(`a${t}`, `Answer ${t}`),
  ]).flat()
  await mount(turns, false, 300)
  await expect.element(page.getByText("Answer 5")).toBeVisible()
  const scroller = document.querySelector<HTMLElement>('[data-testid="transcript"]')!
  await vi.waitFor(() => {
    scroller.scrollTop = scroller.scrollHeight
    expect(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight).toBeLessThan(2)
  })
  const line = page.getByTestId("turn-line").last()
  // Scroll anchoring changes scrollTop as rows above are first drawn, without moving what shows.
  const lineTop = () =>
    line.element().getBoundingClientRect().top - scroller.getBoundingClientRect().top
  const before = lineTop()

  await line.click()
  await expect.element(line).toHaveAttribute("aria-expanded", "true")
  await expect.element(page.getByTestId("step-summary").last()).toBeVisible()

  expect(lineTop()).toBe(before)
})

test("a session of 200 turns of 30 calls loads older pages without rendering the folded calls", async () => {
  const { user, text, call } = items()
  const turns = Array.from({ length: 200 }, (_, t) => [
    user(`u${t}`, `Question ${t}`),
    text(`t${t}`),
    ...Array.from({ length: 30 }, (_, c) => call(`c${t}-${c}`)),
    text(`a${t}`, `Answer ${t}`),
  ]).flat()
  await mount(turns, false, 400)
  await expect.element(page.getByText("Answer 199")).toBeVisible()
  const scroller = document.querySelector<HTMLElement>('[data-testid="transcript"]')!

  const turnsShown = () => document.querySelectorAll('[data-testid="turn"]').length
  const firstPage = turnsShown()
  const toolRowsSeen: number[] = []
  await vi.waitFor(() => {
    scroller.scrollTop = 0
    toolRowsSeen.push(toolRows().length)
    expect(turnsShown()).toBeGreaterThan(firstPage)
  })
  expect(Math.max(...toolRowsSeen)).toBe(0)
})

const earlierLine = () => page.getByTestId("earlier-steps")
const scroller = () => document.querySelector<HTMLElement>('[data-testid="transcript"]')!
const topOf = (element: Element) => element.getBoundingClientRect().top

// Step n holds one call c<n>; the agent writes "Step n" before it.
const stepsOf = (count: number, options: { failed?: number[]; agent?: number[] } = {}) => {
  const { user, text, call } = items(Date.now())
  return [
    user("u1", "fix it"),
    ...Array.from({ length: count }, (_, i) => {
      const n = i + 1
      const status = options.failed?.includes(n) ? "error" : n === count ? "running" : "done"
      return [
        text(`t${n}`, `Step ${n}`),
        call(`c${n}`, options.agent?.includes(n) ? "agent" : "command", status),
      ]
    }).flat(),
  ]
}

const scrollToEnd = async () => {
  await vi.waitFor(() => {
    scroller().scrollTop = scroller().scrollHeight
    expect(scroller().scrollHeight - scroller().scrollTop - scroller().clientHeight).toBeLessThan(2)
  })
}

test("a click and Enter unfold and fold the earlier steps, and the line stays in place", async () => {
  await mount(stepsOf(13, { failed: [2] }), true, 400)
  await expect.element(earlierLine()).toBeVisible()
  await scrollToEnd()
  const before = topOf(earlierLine().element())

  await earlierLine().click()
  await expect.element(earlierLine()).toHaveTextContent("Hide 10 earlier steps · 1 failed")
  await expect.element(earlierLine()).toHaveAttribute("aria-expanded", "true")
  expect(page.getByTestId("turn-step").all()).toHaveLength(13)
  expect(topOf(earlierLine().element())).toBe(before)

  await userEvent.keyboard("{Enter}")
  await expect.element(earlierLine()).toHaveTextContent("10 earlier steps · 1 failed")
  await expect.element(earlierLine()).not.toHaveTextContent("Hide")
  expect(page.getByTestId("turn-step").all()).toHaveLength(3)
  expect(topOf(earlierLine().element())).toBe(before)

  await userEvent.keyboard("{Enter}")
  await expect.element(earlierLine()).toHaveAttribute("aria-expanded", "true")
  expect(topOf(earlierLine().element())).toBe(before)
})

test("unfolded earlier steps stay unfolded after a session switch", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", stepsOf(13))
  server.seedItems("s2", [items().user("other", "Another session")])
  const screen = await render(view(server, { live: true }))
  await earlierLine().click()
  await expect.element(earlierLine()).toHaveAttribute("aria-expanded", "true")

  await screen.rerender(view(server, { sessionId: "s2", live: true }))
  await expect.element(page.getByText("Another session")).toBeVisible()
  await screen.rerender(view(server, { live: true }))

  await expect.element(earlierLine()).toHaveAttribute("aria-expanded", "true")
  expect(page.getByTestId("turn-step").all()).toHaveLength(13)
})

test("an unmarked thought is a row among the calls: its first sentence shimmers while it streams, and it unfolds the whole text", async () => {
  const { user, call, thinking } = items(Date.now())
  const server = await mount(
    [user("u1"), call("c1"), thinking("k1", "Looking for the **rules**. Then\nSecond line", false)],
    true,
  )
  const row = page.getByTestId("thinking")
  const preview = row.getByText("Looking for the rules.", { exact: true })
  await expect.element(preview).toHaveClass(/iv-shimmer/)
  expect(row.element().closest(".iv-turn__call")).not.toBeNull()
  expect(page.getByTestId("thought-heading").all()).toHaveLength(0)
  expect(page.getByTestId("turn-step").all()).toHaveLength(1)

  server.pushItem(call("c2"))
  await expect.element(preview).not.toHaveClass(/iv-shimmer/)
  await preview.click()
  await vi.waitFor(() =>
    expect(row.element().querySelector(".iv-turn__thought")?.textContent).toContain("Second line"),
  )
})

test("a thought heads its step: its title shimmers while it streams, and its text stays unfolded after a session switch", async () => {
  const { user, call, thinking } = items(Date.now())
  const server = makeFakeServer()
  server.seedItems("s1", [
    user("u1"),
    call("c1"),
    thinking("k1", "**Reading the rules**\n\nThe turns come first"),
  ])
  server.seedItems("s2", [items().user("other", "Another session")])
  const screen = await render(view(server, { live: true }))
  const heading = page.getByTestId("thought-heading")
  const title = heading.getByText("Reading the rules")
  const body = () => document.querySelector(".iv-turn__thought")
  await expect.element(title).toHaveClass(/iv-shimmer/)
  expect(page.getByTestId("turn-step").all()).toHaveLength(2)

  server.pushItem(call("c2"))
  await expect.element(title).not.toHaveClass(/iv-shimmer/)
  expect(body()).toBeNull()
  await heading.click()
  await vi.waitFor(() => expect(body()?.textContent).toBe("The turns come first"))

  await screen.rerender(view(server, { sessionId: "s2", live: true }))
  await expect.element(page.getByText("Another session")).toBeVisible()
  await screen.rerender(view(server, { live: true }))
  await vi.waitFor(() => expect(body()).not.toBeNull())
})

test("a thought without a title heads its step with its first sentence, and unfolds the whole text", async () => {
  const { user, call, thinking, text } = items()
  await mount([
    user("u1"),
    thinking("k1", "Looking for the **rules**. Then the turns\nSecond line"),
    call("c1"),
    text("a1", "Done"),
  ])
  await turnLine().click()
  const heading = page.getByTestId("thought-heading")
  await vi.waitFor(() => expect(heading.element().textContent).toBe("Looking for the rules."))
  expect(page.getByTestId("turn-step").all()).toHaveLength(1)

  await heading.click()
  await expect.element(heading).toHaveAttribute("aria-expanded", "true")
  await vi.waitFor(() =>
    expect(document.querySelector(".iv-turn__thought")?.textContent).toContain("Second line"),
  )
})

test("while the turn runs, a step that leaves the last 3 goes, and the earlier line counts it", async () => {
  const { user, text, call } = items(Date.now())
  const server = await mount(
    [user("u1"), ...["1", "2", "3"].flatMap((n) => [text(`t${n}`, `Step ${n}`), call(`c${n}`)])],
    true,
  )
  await expect.element(page.getByText("Step 1")).toBeVisible()
  expect(earlierLine().query()).toBeNull()

  server.pushItem(text("t4", "Step 4"))
  await expect.element(earlierLine()).toHaveTextContent("1 earlier step")
  await expect.element(page.getByText("Step 1")).not.toBeInTheDocument()
})

const callList = () =>
  page.getByTestId("turn-step").last().element().querySelector<HTMLElement>(".iv-turn__calls")!
const atListEnd = (list: HTMLElement) => list.scrollHeight - list.scrollTop - list.clientHeight < 2

test("while the turn runs, an open step of 11 calls shows 8 rows that follow the newest call", async () => {
  const { user, text, call } = items(Date.now())
  const server = await mount(
    [user("u1"), text("t1", "Running"), ...Array.from({ length: 11 }, (_, i) => call(`c${i + 1}`))],
    true,
  )
  await expect.element(page.getByText("tool-c11")).toBeVisible()
  const list = callList()
  const row = list.querySelector<HTMLElement>(".iv-turn__call")!.offsetHeight
  expect(list.scrollHeight).toBeGreaterThan(list.clientHeight)
  expect(Math.round(list.clientHeight / row)).toBe(8)
  await vi.waitFor(() => expect(atListEnd(list)).toBe(true))

  list.scrollTop = 0
  list.dispatchEvent(new Event("scroll"))
  server.pushItem(call("c12"))
  await expect.element(page.getByText("tool-c12")).toBeInTheDocument()
  expect(callList().scrollTop).toBe(0)

  list.scrollTop = list.scrollHeight
  list.dispatchEvent(new Event("scroll"))
  server.pushItem(call("c13"))
  await expect.element(page.getByText("tool-c13")).toBeVisible()
  await vi.waitFor(() => expect(atListEnd(callList())).toBe(true))
})

test("a wheel up in the calls keeps their place when a call arrives before the scroll event", async () => {
  const { user, text, call } = items(Date.now())
  const server = await mount(
    [user("u1"), text("t1", "Running"), ...Array.from({ length: 11 }, (_, i) => call(`c${i + 1}`))],
    true,
  )
  await expect.element(page.getByText("tool-c11")).toBeVisible()
  const list = callList()
  await vi.waitFor(() => expect(atListEnd(list)).toBe(true))

  list.dispatchEvent(new WheelEvent("wheel", { deltaY: -40, bubbles: true }))
  list.scrollTop = 0
  server.pushItem(call("c12"))
  await expect.element(page.getByText("tool-c12")).toBeInTheDocument()
  expect(callList().scrollTop).toBe(0)
})

test("an open step of 8 calls does not scroll", async () => {
  const { user, text, call } = items(Date.now())
  await mount(
    [user("u1"), text("t1", "Running"), ...Array.from({ length: 8 }, (_, i) => call(`c${i + 1}`))],
    true,
  )
  await expect.element(page.getByText("tool-c8")).toBeVisible()
  expect(callList().scrollHeight).toBe(callList().clientHeight)
})

test("while the turn runs, a step of 9 calls the user unfolds also stops at 8 rows", async () => {
  const { user, text, call } = items(Date.now())
  await mount(
    [
      user("u1"),
      text("t1", "Reading"),
      ...Array.from({ length: 9 }, (_, i) => call(`c${i + 1}`, "read")),
      text("t2", "Running"),
      call("r1", "command", "running"),
    ],
    true,
  )

  await page.getByTestId("step-summary").first().click()
  await expect.element(page.getByText("tool-c9")).toBeInTheDocument()
  const list = page
    .getByTestId("turn-step")
    .first()
    .element()
    .querySelector<HTMLElement>(".iv-turn__calls")!
  expect(list.scrollHeight).toBeGreaterThan(list.clientHeight)
  await vi.waitFor(() => expect(atListEnd(list)).toBe(true))
})

test("a prompt longer than its fold shows a Show more link that opens it all", async () => {
  const long = Array.from({ length: 12 }, (_, i) => `Line ${i + 1}`).join("\n")
  await render(<PromptBubble prompt={long} />)

  await page.getByRole("button", { name: "Show more" }).click()

  await expect.element(page.getByRole("button", { name: "Show less" })).toBeVisible()
  await expect.element(page.getByTestId("task-prompt")).not.toHaveAttribute("data-folded")
})

test("a short prompt has no Show more link", async () => {
  await render(<PromptBubble prompt="Review it" />)

  await expect.element(page.getByText("Review it")).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Show more" })).not.toBeInTheDocument()
})

const withStopAskedAt = (server: ReturnType<typeof makeFakeServer>, at: number) => (
  <RegistryProvider
    initialValues={[
      [serverClientLayerAtom, server.layer],
      [stopAskedAtOf("s1"), at],
    ]}
  >
    <PluginsProvider plugins={builtinPlugins}>
      <TranscriptView sessionId="s1" live />
    </PluginsProvider>
  </RegistryProvider>
)

test("a running turn the user asked to stop reads Stopping…", async () => {
  const { user, call } = items(10_000)
  const server = makeFakeServer()
  server.seedItems("s1", [user("u1", "fix it"), call("c1", "command", "running")])
  await render(withStopAskedAt(server, 20_000))
  await expect.element(turnLine()).toHaveTextContent("Stopping…")
})

test("a turn that started after the user asked to stop the one before reads Working", async () => {
  const { user, call } = items(10_000)
  const server = makeFakeServer()
  server.seedItems("s1", [user("u1", "fix it"), call("c1", "command", "running")])
  await render(withStopAskedAt(server, 5_000))
  await expect.element(page.getByTestId("turn-clock")).toBeVisible()
  await expect.element(turnLine()).not.toHaveTextContent("Stopping…")
})
