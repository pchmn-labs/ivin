import { RegistryContext, RegistryProvider, useAtomMount } from "@effect/atom-react"
import type { AtomRegistry } from "effect/reactivity"
import { useContext, useEffect } from "react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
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
import { makeTestSession } from "../../../core/test-session.ts"
import { OFF_SCREEN_FLUSH_MS, PAGE_SIZE, transcriptOf } from "../atoms/get-items.ts"
import { loadItemsBeforeAtom } from "../atoms/load-items-before.ts"
import { fromEnd, message, scrollEvent, scroller, toolCall, userMessage } from "../test-items.ts"
import { type FirstWorktree, TranscriptView } from "./transcript-view.tsx"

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

// The image files the transcript asks the window to load: one per <img> it has drawn.
const loadedImages = () =>
  [...document.querySelectorAll<HTMLImageElement>("img")].map((image) => image.getAttribute("src"))

test("the transcript stays put when scrolled up and follows when at the bottom", async () => {
  const server = makeFakeServer()
  server.seedItems(
    "s1",
    Array.from({ length: 40 }, (_, i) => message(i)),
  )
  server.sessions.set("s1", makeTestSession({ id: "s1", started: false, title: "New session" }))

  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ height: 300 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId="s1" />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )

  await expect.element(page.getByText("message 39", { exact: true })).toBeVisible()

  const scrolled = scrollEvent()
  scroller().dispatchEvent(new WheelEvent("wheel", { deltaY: -250 }))
  scroller().scrollTop -= 250
  await scrolled
  const scrolledUpTo = scroller().scrollTop
  const heightBefore = scroller().scrollHeight
  server.pushItem(message(40))
  await expect.poll(() => scroller().scrollHeight).toBeGreaterThan(heightBefore)
  expect(scroller().scrollTop).toBe(scrolledUpTo)

  // The virtual list grows as rows are measured, so one jump may stop short of the bottom.
  await vi.waitFor(() => {
    scroller().scrollTop = scroller().scrollHeight
    expect(page.getByText("message 40", { exact: true }).query()).not.toBeNull()
  })
  await expect.element(page.getByText("message 40", { exact: true })).toBeVisible()
  server.pushItem(message(41))
  await expect.element(page.getByText("message 41", { exact: true })).toBeVisible()
})

test("a transcript of 200 images loads only the images of the rows near the screen, and takes out those far from it", async () => {
  const server = makeFakeServer()
  server.seedItems(
    "s1",
    Array.from({ length: 200 }, (_, i) => ({
      id: `m${i}`,
      sessionId: "s1",
      position: i,
      at: 0,
      type: "message" as const,
      role: "user" as const,
      text: `shot ${i} [Image #${i + 1}]`,
      images: [{ id: `img-${i + 1}`, number: i + 1, mediaType: "image/png" as const }],
      steer: false,
    })),
  )

  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ height: 300 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId="s1" />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )

  await expect.element(page.getByText("shot 199", { exact: false })).toBeVisible()
  const last = "ivin-image://s1/img-200.png?thumbnail"
  await vi.waitFor(() => expect(loadedImages()).toContain(last))
  const onScreen = new Set(loadedImages())
  expect(onScreen.size).toBeLessThan(20)

  await vi.waitFor(() => {
    scroller().scrollTop = 0
    expect(loadedImages().some((src) => !onScreen.has(src))).toBe(true)
  })
  expect(new Set(loadedImages()).size).toBeLessThan(200)
  await vi.waitFor(() => {
    scroller().scrollTop = 0
    expect(loadedImages()).not.toContain(last)
  })
})

const longAnswer = (position: number, lines = 30) =>
  message(position, Array.from({ length: lines }, (_, i) => `line ${i}`).join("\n\n"))

// The session's tab keeps its transcript in memory while the view is closed, as switching tabs does.
function KeptTranscript() {
  useAtomMount(transcriptOf("s1").list.ids)
  return null
}

const switchableView = (
  server: ReturnType<typeof makeFakeServer>,
  shown: boolean,
  live = false,
) => (
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <KeptTranscript />
    <div style={{ position: "relative", height: 300 }}>
      <PluginsProvider plugins={builtinPlugins}>
        {shown && <TranscriptView sessionId="s1" live={live} />}
      </PluginsProvider>
    </div>
  </RegistryProvider>
)

const fortyMessages = () => Array.from({ length: 40 }, (_, i) => message(i))

const closeAndOpen = async (
  screen: Awaited<ReturnType<typeof render>>,
  server: ReturnType<typeof makeFakeServer>,
  meanwhile: () => void = () => {},
  live = false,
) => {
  await screen.rerender(switchableView(server, false, live))
  await expect.element(page.getByTestId("transcript")).not.toBeInTheDocument()
  meanwhile()
  await screen.rerender(switchableView(server, true, live))
}

test("the transcript opens again where the user had scrolled it", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", fortyMessages())
  const screen = await render(switchableView(server, true))
  await expect.element(page.getByText("message 39", { exact: true })).toBeVisible()
  const end = scroller().scrollHeight - scroller().clientHeight
  await page.getByTestId("transcript").wheel({ delta: { y: -250 } })
  await expect.poll(() => scroller().scrollTop).toBeLessThan(end - 200)
  await expect.element(page.getByText("message 39", { exact: true })).not.toBeInViewport()
  const scrolledTo = firstRowShown()

  await closeAndOpen(screen, server)

  await vi.waitFor(() => {
    const shown = firstRowShown()
    expect(shown.id).toBe(scrolledTo.id)
    expect(Math.abs(shown.top - scrolledTo.top)).toBeLessThan(2)
  })
})

// Rows above the view may not be drawn yet, so scrollTop alone does not say what shows.
const firstRowShown = () => {
  const viewTop = scroller().getBoundingClientRect().top
  const row = [...scroller().querySelectorAll<HTMLElement>("[data-list-row]")].find(
    (row) => row.getBoundingClientRect().bottom > viewTop,
  )!
  return { id: row.dataset.listRow, top: row.getBoundingClientRect().top - viewTop }
}

test("a transcript left at its end opens again at its end, with the items that came meanwhile", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", fortyMessages())
  const screen = await render(switchableView(server, true))
  await expect.element(page.getByText("message 39", { exact: true })).toBeVisible()

  await closeAndOpen(screen, server, () => {
    for (let i = 40; i < 45; i++) server.pushItem(message(i))
  })

  await expect.element(page.getByText("message 44", { exact: true })).toBeVisible()
})

test("a streaming transcript opens with the text that came while it was off screen", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", fortyMessages())
  const screen = await render(switchableView(server, true))
  await expect.element(page.getByText("message 39", { exact: true })).toBeVisible()
  const setTimer = window.setTimeout.bind(window)
  // The off-screen timer never fires, so only opening the view can apply the text.
  const timers = vi
    .spyOn(window, "setTimeout")
    .mockImplementation(((run: TimerHandler, ms?: number, ...args: unknown[]) =>
      ms === OFF_SCREEN_FLUSH_MS ? 0 : setTimer(run, ms, ...args)) as typeof window.setTimeout)
  try {
    await screen.rerender(switchableView(server, false))
    await expect.element(page.getByTestId("transcript")).not.toBeInTheDocument()
    server.pushChange({
      type: "delta",
      sessionId: "s1",
      itemId: "streamed",
      position: 40,
      kind: "message",
      text: "still streaming",
    })
    await expect
      .poll(() => timers.mock.calls.some(([, ms]) => ms === OFF_SCREEN_FLUSH_MS))
      .toBe(true)
    await screen.rerender(switchableView(server, true))
    await expect.element(page.getByText("still streaming", { exact: true })).toBeVisible()
  } finally {
    timers.mockRestore()
  }
})

let registry!: AtomRegistry.AtomRegistry
function CaptureRegistry() {
  const context = useContext(RegistryContext)
  useEffect(() => {
    registry = context
  }, [context])
  return null
}

const heldView = (server: ReturnType<typeof makeFakeServer>, shown: boolean) => (
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <CaptureRegistry />
    <KeptTranscript />
    <div style={{ position: "relative", height: 300 }}>
      <PluginsProvider plugins={builtinPlugins}>
        {shown && <TranscriptView sessionId="s1" />}
      </PluginsProvider>
    </div>
  </RegistryProvider>
)

test("a transcript left at its end keeps only its last page, and scrolling up loads the older ones again", async () => {
  const server = makeFakeServer()
  const total = PAGE_SIZE * 3
  server.seedItems(
    "s1",
    Array.from({ length: total }, (_, i) => message(i)),
  )
  const screen = await render(heldView(server, true))
  await expect.element(page.getByText(`message ${total - 1}`, { exact: true })).toBeVisible()
  const ids = () => registry.get(transcriptOf("s1").list.ids)
  registry.mount(loadItemsBeforeAtom)
  registry.set(loadItemsBeforeAtom, "s1")
  await vi.waitFor(() => expect(ids()).toHaveLength(PAGE_SIZE * 2))

  await screen.rerender(heldView(server, false))
  await vi.waitFor(() => expect(ids()).toHaveLength(PAGE_SIZE))
  expect(registry.get(transcriptOf("s1").paging).hasBefore).toBe(true)

  await screen.rerender(heldView(server, true))
  await expect.element(page.getByText(`message ${total - 1}`, { exact: true })).toBeVisible()
  scroller().dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }))
  await vi.waitFor(() => {
    scroller().scrollTop = 0
    expect(page.getByText(`message ${PAGE_SIZE}`, { exact: true }).query()).not.toBeNull()
  })
})

test("scrolling up loads past the pages that hold only a subagent's steps", async () => {
  const server = makeFakeServer()
  const steps = PAGE_SIZE * 2
  server.seedItems("s1", [
    userMessage(0),
    toolCall(1),
    ...Array.from({ length: steps }, (_, i) => ({ ...toolCall(i + 2), parentToolCallId: "t1" })),
    ...Array.from({ length: PAGE_SIZE }, (_, i) => message(steps + 2 + i)),
  ])
  await render(heldView(server, true))
  await expect
    .element(page.getByText(`message ${steps + PAGE_SIZE + 1}`, { exact: true }))
    .toBeVisible()

  scroller().dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }))
  await vi.waitFor(() => {
    scroller().scrollTop = 0
    expect(page.getByText("question 0", { exact: true }).query()).not.toBeNull()
  })
})

test("a transcript left scrolled back keeps the pages it has", async () => {
  const server = makeFakeServer()
  const total = PAGE_SIZE * 3
  server.seedItems(
    "s1",
    Array.from({ length: total }, (_, i) => message(i)),
  )
  const screen = await render(heldView(server, true))
  await expect.element(page.getByText(`message ${total - 1}`, { exact: true })).toBeVisible()
  scroller().dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }))
  await vi.waitFor(() => {
    scroller().scrollTop = 0
    expect(page.getByText(`message ${PAGE_SIZE}`, { exact: true }).query()).not.toBeNull()
  })
  scroller().dispatchEvent(new Event("scroll"))

  await screen.rerender(heldView(server, false))
  await expect.element(page.getByTestId("transcript")).not.toBeInTheDocument()
  expect(registry.get(transcriptOf("s1").list.ids).length).toBeGreaterThan(PAGE_SIZE)
})

test("a transcript that cannot load says so with Retry, and Retry loads it", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", [message(0)])
  server.failNextCall("transcript.watchItems")
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ position: "relative", height: 300 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId="s1" />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )

  await expect.element(page.getByText("The transcript could not be loaded.")).toBeVisible()
  expect(document.body.textContent).not.toContain("Loading the transcript")

  await page.getByRole("button", { name: "Retry" }).click()
  await expect.element(page.getByText("message 0", { exact: true })).toBeVisible()
  expect(document.body.textContent).not.toContain("could not be loaded")
})

test("a transcript of a session that no longer exists says that, with no Retry", async () => {
  const server = makeFakeServer()
  server.failNextCall("transcript.watchItems")
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ position: "relative", height: 300 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId="s1" sessionGone />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )

  await expect.element(page.getByText("This session no longer exists.")).toBeVisible()
  expect(page.getByRole("button", { name: "Retry" }).query()).toBeNull()
})

const sendMessage = async (server: ReturnType<typeof makeFakeServer>) => {
  server.seedItems("s1", [userMessage(0), ...Array.from({ length: 39 }, (_, i) => message(i + 1))])
  const screen = await render(switchableView(server, true))
  await expect.element(page.getByText("message 39", { exact: true })).toBeVisible()
  server.pushItem(userMessage(40))
  await expect.element(page.getByText("question 40", { exact: true })).toBeVisible()
  await screen.rerender(switchableView(server, true, true))
  return screen
}

test.each([
  ["short", message(41, "the answer"), "the answer"],
  ["long", longAnswer(41), "line 29"],
])(
  "a %s answer that came while the transcript was closed opens at its end, never an empty area",
  async (_, answer, text) => {
    const server = makeFakeServer()
    const screen = await sendMessage(server)

    await closeAndOpen(screen, server, () => server.pushItem(answer), true)

    await expect.element(page.getByText(text, { exact: true })).toBeVisible()
    await vi.waitFor(() => expect(fromEnd()).toBeLessThan(2))
  },
)

test("a transcript closed after a turn ended with a long answer opens again at its end", async () => {
  const server = makeFakeServer()
  const screen = await sendMessage(server)
  server.pushItem(toolCall(41))
  server.pushItem(longAnswer(42))
  await expect.poll(fromEnd).toBeLessThan(2)
  await screen.rerender(switchableView(server, true, false))

  await closeAndOpen(screen, server)

  await expect.element(page.getByText("line 29", { exact: true })).toBeVisible()
  await vi.waitFor(() => expect(fromEnd()).toBeLessThan(2))
})

test("the pointer on the skill a sent message starts with shows the skill's description", async () => {
  const server = makeFakeServer()
  server.agentCommands = [
    {
      name: "prototype",
      description: "Builds a UI prototype.",
      argumentHint: "<idea>",
      kind: "skill",
      source: "user",
    },
  ]
  server.seedItems("s1", [
    {
      id: "m0",
      sessionId: "s1",
      position: 0,
      at: 0,
      type: "message",
      role: "user",
      text: "/prototype a card",
      images: [],
      steer: false,
    },
  ])
  server.sessions.set("s1", makeTestSession({ id: "s1", started: false, title: "New session" }))

  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ height: 300 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId="s1" />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )

  await page.getByText("/prototype", { exact: true }).hover()
  await expect.element(page.getByText("Builds a UI prototype.")).toBeVisible()
  await expect.element(page.getByText("User skill")).toBeVisible()
})

const editedTurn = (end: "answer" | "stopped"): TranscriptItem[] => {
  const base = { sessionId: "s1", at: 0 }
  return [
    { ...userMessage(0), ...base },
    {
      ...base,
      id: "m1",
      position: 1,
      type: "tool_call",
      toolCallId: "t1",
      name: "Edit",
      kind: "edit",
      input: { file_path: "/w/src/a.ts", old_string: "a", new_string: "b" },
      status: "done",
      output: "updated",
    },
    end === "answer"
      ? { ...message(2, "All done"), ...base }
      : { ...base, id: "m2", position: 2, type: "interruption" },
  ]
}

test.each([
  ["answer", true],
  ["stopped", false],
] as const)("a turn that ends by %s: the changed files card shows is %s", async (end, shows) => {
  const server = makeFakeServer()
  server.seedItems("s1", editedTurn(end))
  server.sessions.set("s1", makeTestSession({ id: "s1", started: false, title: "New session" }))

  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ height: 400 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId="s1" />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )

  await expect.element(page.getByText("question 0")).toBeVisible()
  const card = page.getByText("Changed 1 file", { exact: true })
  if (shows) await expect.element(card).toBeVisible()
  else await expect.element(card).not.toBeInTheDocument()
})

const worktreeSession = () => {
  const server = makeFakeServer()
  server.seedItems("s1", [userMessage(1)])
  server.sessions.set("s1", makeTestSession({ id: "s1", started: false, title: "New session" }))
  const view = (firstWorktree: FirstWorktree | undefined) => (
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ height: 300 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId="s1" firstWorktree={firstWorktree} />
        </PluginsProvider>
      </div>
    </RegistryProvider>
  )
  const pushFolderLine = () =>
    server.pushItem({
      id: "folder",
      sessionId: "s1",
      position: 0,
      at: 0,
      type: "working_folder",
      path: "/project/.worktrees/project-s1",
      inWorktree: true,
      branch: "ivin/s1",
      cause: "creation",
      worktreesIgnored: true,
    })
  return { server, view, pushFolderLine }
}

test.each([
  ["before", "status"],
  ["after", "line"],
] as const)(
  "the first message keeps its place when the session's status changes %s the worktree line arrives",
  async (_, first) => {
    const { server, view, pushFolderLine } = worktreeSession()
    const screen = await render(view("pending"))
    const question = page.getByText("question 1", { exact: true })
    await expect.element(question).toBeVisible()
    await expect.element(page.getByTestId("preparing-worktree")).toBeVisible()
    const top = question.element().getBoundingClientRect().top

    if (first === "status") {
      await screen.rerender(view(undefined))
      // An item below redraws the list, so the header has taken the new status when it shows.
      server.pushItem(userMessage(2))
      await expect.element(page.getByText("question 2", { exact: true })).toBeVisible()
      await expect.element(page.getByTestId("preparing-worktree")).toBeVisible()
      expect(question.element().getBoundingClientRect().top).toBe(top)
    }
    pushFolderLine()
    await expect.element(page.getByText("ivin/s1", { exact: true })).toBeVisible()
    await expect.element(page.getByTestId("preparing-worktree")).not.toBeInTheDocument()
    expect(question.element().getBoundingClientRect().top).toBe(top)

    await screen.rerender(view(undefined))
    expect(question.element().getBoundingClientRect().top).toBe(top)
  },
)

test("the worktree placeholder goes when the first message makes no worktree after all", async () => {
  const { view } = worktreeSession()
  const screen = await render(view("pending"))
  await expect.element(page.getByTestId("preparing-worktree")).toBeVisible()

  await screen.rerender(view("none"))
  await expect.element(page.getByTestId("preparing-worktree")).not.toBeInTheDocument()
  await screen.rerender(view(undefined))
  await expect.element(page.getByTestId("preparing-worktree")).not.toBeInTheDocument()
})

test("a changed file's preview builds its diff when it opens", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", editedTurn("answer"))
  server.sessions.set("s1", makeTestSession({ id: "s1", started: false, title: "New session" }))

  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ height: 400 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId="s1" />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )

  await expect.element(page.getByText("Changed 1 file", { exact: true })).toBeVisible()
  expect(page.getByLabelText("Change preview").query()).toBeNull()
  await page.getByRole("button", { name: /a\.ts/ }).hover()
  await expect.element(page.getByLabelText("Change preview")).toBeVisible()
  await expect
    .poll(
      () =>
        page
          .getByLabelText("Change preview")
          .element()
          .querySelector('.iv-diff-text__line[data-kind="added"]')?.textContent,
    )
    .toContain("b")
})
