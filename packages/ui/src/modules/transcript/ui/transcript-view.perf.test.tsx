import { RegistryProvider } from "@effect/atom-react"
import { expect, test, vi, type TestContext } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import type { ImageData, ToolKind, TranscriptItem } from "@ivin/contracts/transcript"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeAnnotationSlice } from "../../../core/fake-server/annotation.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { fakeTranscriptSlice } from "../../../core/fake-server/transcript.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { foldsOf } from "../atoms/folds.ts"
import { PAGE_SIZE } from "../atoms/get-items.ts"
import { rememberSentImages } from "../atoms/sent-images.ts"
import { fromEnd, message, scroller, toolCall, userMessage } from "../test-items.ts"
import { setMessageActions } from "./test-settings.ts"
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

// Below 30 frames a second, the transcript visibly stutters; headless Chromium caps rAF at 60.
const MIN_FPS = 30
const SCROLL_FRAMES = 50
const TURNS = 100
const STREAMED_TOKENS = 2_000
const TOKENS_PER_FRAME = 25
const SESSION = "s1"
const TOOL_KINDS: ReadonlyArray<ToolKind> = ["read", "search", "edit", "command"]

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))
const wait150ms = () => new Promise((resolve) => setTimeout(resolve, 150))

const answer = (turn: number) =>
  [
    `## Step ${turn}: what changed`,
    `The transcript keeps every row in an atom of its own, so turn ${turn} only re-renders the rows it touches. The rest of this answer walks through the change, the reasons behind it, and how to check it by hand before merging.`,
    "- The list holds ids, and each item reads its own atom.\n- Deltas are coalesced per frame before they reach the atoms.\n- Finished Markdown blocks are memoised.",
    "```ts",
    `export const turn${turn} = (items: ReadonlyArray<Item>) =>`,
    "  items",
    '    .filter((item) => item.type === "message")',
    "    .map((item) => ({ id: item.id, text: item.text.trim() }))",
    "    .reduce((rows, row) => [...rows, row], [] as Row[])",
    "```",
    `Run the tests with \`pnpm test\`, then read \`packages/ui/src/modules/transcript/ui/turn-${turn}.tsx:42\` and scroll a long session from top to bottom.`,
  ].join("\n\n")

// Short blocks of every kind, so a few tokens close many blocks.
const streamedSection = (section: number) =>
  [
    `## Part ${section}`,
    `Each part adds a block.`,
    "- One item.\n- Another item.",
    "```ts\nconst part = 1\n```",
    `See \`turn-${section}.tsx:4\`.`,
  ].join("\n\n")

// Eight items a turn: a user message, four tool calls in two steps, and a Markdown answer.
const transcript = (turns: number) => {
  const items: TranscriptItem[] = []
  const images: ImageData[] = []
  const base = (id: string) => itemFields(id, items.length)
  for (let turn = 0; turn < turns; turn++) {
    const image =
      turn % 6 === 0
        ? { id: `img-${turn}`, number: images.length + 1, mediaType: "image/png" as const }
        : null
    if (image) images.push({ ...image, base64: pngBase64(image.number) })
    items.push({
      ...base(`u${turn}`),
      type: "message",
      role: "user",
      text: image
        ? `Here is what turn ${turn} looks like [Image #${image.number}], fix the spacing`
        : `Question ${turn}: why does the list jump when a row grows?`,
      images: image ? [image] : [],
      steer: false,
    })
    for (let call = 0; call < 4; call++) {
      if (call === 0 || call === 2) {
        items.push({
          ...base(`s${turn}-${call}`),
          type: "message",
          role: "assistant",
          text: call === 0 ? "Looking at the code first." : "Now changing it.",
          images: [],
          steer: false,
        })
      }
      items.push({
        ...base(`c${turn}-${call}`),
        type: "tool_call",
        toolCallId: `c${turn}-${call}`,
        ...(call === 1
          ? { name: "Read", kind: "read", input: { file_path: `packages/ui/src/turn-${turn}.ts` } }
          : {
              name: "Bash",
              kind: TOOL_KINDS[call % TOOL_KINDS.length]!,
              input: {
                command: `rg "transcript" packages/ui/src --glob '*.tsx' -n | head -${call + 10}`,
              },
            }),
        status: "done",
        output: `packages/ui/src/modules/transcript/ui/transcript-view.tsx:${call + 1}: match`,
      })
    }
    items.push({
      ...base(`a${turn}`),
      type: "message",
      role: "assistant",
      text: answer(turn),
      images: [],
      steer: false,
    })
  }
  return { items, images }
}

const itemFields = (id: string, position: number) => ({
  id,
  sessionId: SESSION,
  position,
  at: position * 1000,
})

const pngBase64 = (number: number) => {
  const canvas = document.createElement("canvas")
  canvas.width = 240
  canvas.height = 150
  const context = canvas.getContext("2d")!
  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height)
  gradient.addColorStop(0, `hsl(${(number * 47) % 360} 60% 40%)`)
  gradient.addColorStop(1, `hsl(${(number * 47 + 120) % 360} 60% 60%)`)
  context.fillStyle = gradient
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = "white"
  context.font = "32px sans-serif"
  context.fillText(`#${number}`, 20, 80)
  return canvas.toDataURL("image/png").slice("data:image/png;base64,".length)
}

const mount = async (
  items: ReadonlyArray<TranscriptItem>,
  options: { live?: boolean; folds?: ReadonlyMap<string, boolean> } = {},
) => {
  await page.viewport(1280, 800)
  const server = makeFakeServer()
  server.seedItems(SESSION, items)
  await render(
    <RegistryProvider
      initialValues={[
        [serverClientLayerAtom, server.layer],
        [foldsOf(SESSION), options.folds ?? new Map()],
      ]}
    >
      <div style={{ position: "relative", height: 800 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId={SESSION} live={options.live ?? false} />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )
  return server
}

const measureFps = async (frames: number, onFrame: (frame: number) => void) => {
  const start = await nextFrame()
  let last = start
  for (let frame = 1; frame <= frames; frame++) {
    onFrame(frame)
    last = await nextFrame()
  }
  return (frames * 1000) / (last - start)
}

// An annotation, not a log: Vitest hides the logs of passing tests, and CI turns it into a notice.
const expectFps = async (annotate: TestContext["annotate"], what: string, fps: number) => {
  await annotate(`${what}: ${fps.toFixed(1)} fps`)
  expect(fps, `${what} ran at ${fps.toFixed(1)} fps`).toBeGreaterThanOrEqual(MIN_FPS)
}

test(
  "scrolling an 800-item transcript from top to bottom keeps the frame rate",
  { timeout: 120_000 },
  async ({ annotate }) => {
    const { items, images } = transcript(TURNS)
    expect(items).toHaveLength(TURNS * 8)
    // The app shows a message's images from these until the server has written their files.
    rememberSentImages(images)
    const everyThirdTurnUnfolded = new Map(
      Array.from({ length: TURNS }, (_, turn) => [`work:u${turn}`, turn % 3 === 0] as const),
    )
    await mount(items, { folds: everyThirdTurnUnfolded })
    const lastAnswer = page.getByText(`Step ${TURNS - 1}: what changed`)
    await expect.element(lastAnswer).toBeVisible()

    await vi.waitFor(
      async () => {
        scroller().scrollTop = 0
        for (let frame = 0; frame < 4; frame++) await nextFrame()
        expect(document.querySelector('[data-row-id="u0"]')).not.toBeNull()
      },
      { timeout: 60_000, interval: 0 },
    )
    const decoded = () =>
      [...document.querySelectorAll<HTMLImageElement>('img[src^="data:image/png"]')].filter(
        (image) => image.naturalWidth > 0,
      )
    await vi.waitFor(() => expect(decoded().length).toBeGreaterThan(0))

    const fps = await measureFps(SCROLL_FRAMES, (frame) => {
      const list = scroller()
      list.scrollTop = ((list.scrollHeight - list.clientHeight) * frame) / SCROLL_FRAMES
    })

    expect(lastAnswer.query()).not.toBeNull()
    await expectFps(annotate, "scrolling", fps)
  },
)

// `transcript`, whose every turn first makes a list of 10 to-dos, then checks one off after each call.
const transcriptWithTodos = (turns: number) => {
  const withLists = transcript(turns).items.flatMap((item): TranscriptItem[] => {
    const list = (id: string, done: number): TranscriptItem => ({
      ...itemFields(id, 0),
      type: "tool_call",
      toolCallId: id,
      name: "TodoWrite",
      kind: "todo",
      input: {},
      status: "done",
      output: "",
      todos: Array.from({ length: 10 }, (_, index) => ({
        id: `${index}`,
        text: `Change part ${index} of the transcript`,
        status: index < done ? "completed" : index === done ? "in_progress" : "pending",
      })),
    })
    if (item.type === "message" && item.role === "user") return [item, list(`l${item.id}`, 0)]
    if (item.type === "tool_call")
      return [item, list(`l${item.id}`, Number(item.id.split("-")[1]) + 1)]
    return [item]
  })
  return withLists.map((item, position): TranscriptItem => ({
    ...item,
    position,
    at: position * 1000,
  }))
}

test(
  "scrolling 100 turns that each have a to-do list keeps the frame rate",
  { timeout: 120_000 },
  async ({ annotate }) => {
    const unfolded = new Map(
      Array.from({ length: TURNS }, (_, turn) => [`work:u${turn}`, true] as const),
    )
    await mount(transcriptWithTodos(TURNS), { folds: unfolded })
    await expect.element(page.getByText(`Step ${TURNS - 1}: what changed`)).toBeVisible()
    await vi.waitFor(
      async () => {
        scroller().scrollTop = 0
        for (let frame = 0; frame < 4; frame++) await nextFrame()
        expect(document.querySelector('[data-row-id="u0"]')).not.toBeNull()
      },
      { timeout: 60_000, interval: 0 },
    )

    const fps = await measureFps(SCROLL_FRAMES, (frame) => {
      const list = scroller()
      list.scrollTop = ((list.scrollHeight - list.clientHeight) * frame) / SCROLL_FRAMES
    })

    await expectFps(annotate, "scrolling with to-do lists", fps)
  },
)

test(
  "scrolling a transcript of 300 user messages with their column of marks keeps the frame rate",
  { timeout: 120_000 },
  async ({ annotate }) => {
    const items = Array.from({ length: 300 }, (_, turn): TranscriptItem[] => [
      {
        ...itemFields(`u${turn}`, 2 * turn),
        type: "message",
        role: "user",
        text: `Question ${turn}: why does the list jump when a row grows?`,
        images: [],
        steer: false,
      },
      {
        ...itemFields(`a${turn}`, 2 * turn + 1),
        type: "message",
        role: "assistant",
        text: answer(turn),
        images: [],
        steer: false,
      },
    ]).flat()
    await mount(items)
    const marks = page.getByTestId("message-marks").getByRole("option")
    await expect.poll(() => marks.all().length).toBeGreaterThan(0)
    // Loads every page down to the first message, so the scroll goes through all of them.
    await marks.first().click()
    await expect.element(page.getByText("Question 0:", { exact: false })).toBeVisible()

    const fps = await measureFps(SCROLL_FRAMES, (frame) => {
      const list = scroller()
      list.scrollTop = ((list.scrollHeight - list.clientHeight) * frame) / SCROLL_FRAMES
    })

    await expectFps(annotate, "scrolling with the column of marks", fps)
  },
)

// Whole answers, so the stream never ends inside a code block; a word and its space is one token.
const streamedTokens = () => {
  const tokens: string[] = []
  for (let section = 0; tokens.length < STREAMED_TOKENS; section++) {
    tokens.push(...`${streamedSection(section)}\n\n`.split(/(?<=\s)/))
  }
  tokens.push("The end of the streamed answer.")
  return tokens
}

test(
  "streaming a 2,000-token answer while the view follows it keeps the frame rate",
  { timeout: 120_000 },
  async ({ annotate }) => {
    const { items } = transcript(25)
    const lastTurn: TranscriptItem = {
      ...itemFields("u-live", items.length),
      type: "message",
      role: "user",
      text: "Explain the whole change, with code",
      images: [],
      steer: false,
    }
    const server = await mount([...items, lastTurn], { live: true })
    await expect.element(page.getByText("Explain the whole change, with code")).toBeVisible()
    await wait150ms()

    const tokens = streamedTokens()
    const frames = Math.ceil(tokens.length / TOKENS_PER_FRAME)
    const fps = await measureFps(frames, (frame) => {
      for (const text of tokens.slice((frame - 1) * TOKENS_PER_FRAME, frame * TOKENS_PER_FRAME)) {
        server.pushChange({
          type: "delta",
          sessionId: SESSION,
          itemId: "a-live",
          position: lastTurn.position + 1,
          kind: "message",
          text,
        })
      }
    })

    // A few frames at most: a backlog drawn after the measure would hide a slow stream.
    await vi.waitFor(
      () => expect(page.getByText("The end of the streamed answer.").query()).not.toBeNull(),
      { timeout: 100, interval: 16 },
    )
    // The view glides to the end over a few frames.
    await expect
      .poll(() => scroller().scrollHeight - scroller().scrollTop - scroller().clientHeight)
      .toBeLessThan(2)
    await expect.element(page.getByText("The end of the streamed answer.")).toBeInViewport()
    await expectFps(annotate, "streaming", fps)
  },
)

const editedFile = (turn: number, edit: number, version: "old_string" | "new_string") =>
  Array.from({ length: 60 }, (_, line) =>
    version === "new_string" && line % 7 === edit
      ? `  changed(${turn}, ${line})`
      : `  unchanged(${turn}, ${line})`,
  ).join("\n")

// Eight items a turn, as `transcript`, but its tool calls edit files, so each turn's end lists changes.
const editingTranscript = (turns: number) => {
  const items: TranscriptItem[] = []
  for (let turn = 0; turn < turns; turn++) {
    items.push({
      ...itemFields(`u${turn}`, items.length),
      type: "message",
      role: "user",
      text: `Question ${turn}: change these files`,
      images: [],
      steer: false,
    })
    for (let edit = 0; edit < 6; edit++) {
      items.push({
        ...itemFields(`c${turn}-${edit}`, items.length),
        type: "tool_call",
        toolCallId: `c${turn}-${edit}`,
        name: "Edit",
        kind: "edit",
        input: {
          file_path: `/repo/src/turn-${turn}-file-${edit}.ts`,
          old_string: editedFile(turn, edit, "old_string"),
          new_string: editedFile(turn, edit, "new_string"),
        },
        status: "done",
        output: "The file has been updated.",
      })
    }
    items.push({
      ...itemFields(`a${turn}`, items.length),
      type: "message",
      role: "assistant",
      text: `Done with turn ${turn}.`,
      images: [],
      steer: false,
    })
  }
  return items
}

test(
  "an item arriving in a transcript of 100 turns with edits shows within a frame budget",
  { timeout: 120_000 },
  async ({ annotate }) => {
    const items = editingTranscript(TURNS)
    const server = await mount(items)
    await expect.element(page.getByText(`Done with turn ${TURNS - 1}.`)).toBeVisible()
    await wait150ms()

    const start = performance.now()
    server.pushItem({
      ...itemFields("u-new", items.length),
      type: "message",
      role: "user",
      text: "One more question",
      images: [],
      steer: false,
    })
    await vi.waitFor(
      () => expect(page.getByText("One more question", { exact: true }).query()).not.toBeNull(),
      { timeout: 10_000, interval: 0 },
    )
    await nextFrame()
    const elapsed = performance.now() - start

    await annotate(`an item arriving: ${elapsed.toFixed(0)} ms`)
    expect(elapsed, `an item took ${elapsed.toFixed(0)} ms to show`).toBeLessThan(1_000)
  },
)

const topInView = (text: string) =>
  page.getByText(text, { exact: true }).element().getBoundingClientRect().top -
  scroller().getBoundingClientRect().top
const inView = (text: string) => {
  const top = topInView(text)
  return top >= 0 && top < scroller().clientHeight
}

// The seeded history is a turn that has ended; the session runs from the message the test sends.
const sessionView = (server: ReturnType<typeof makeFakeServer>, height: number, live: boolean) => (
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <div style={{ position: "relative", height }}>
      <PluginsProvider plugins={builtinPlugins}>
        <TranscriptView sessionId="s1" live={live} />
      </PluginsProvider>
    </div>
  </RegistryProvider>
)

const longAnswer = (position: number, lines = 30) =>
  message(position, Array.from({ length: lines }, (_, i) => `line ${i}`).join("\n\n"))

const sendQuestion = async (server: ReturnType<typeof makeFakeServer>) => {
  server.seedItems("s1", [userMessage(0), ...Array.from({ length: 39 }, (_, i) => message(i + 1))])
  const screen = await render(sessionView(server, 300, false))
  await expect.element(page.getByText("message 39", { exact: true })).toBeVisible()
  server.pushItem(userMessage(40))
  await expect.element(page.getByText("question 40", { exact: true })).toBeVisible()
  await screen.rerender(sessionView(server, 300, true))
  return screen
}

test("while the agent works, the transcript follows the end of its turn, however long", async () => {
  const server = makeFakeServer()
  await sendQuestion(server)

  server.pushItem(toolCall(41))
  server.pushItem(longAnswer(42))
  await expect.element(page.getByText("line 29", { exact: true })).toBeInTheDocument()
  await expect.poll(fromEnd).toBeLessThan(2)
  expect(
    page.getByText("question 40", { exact: true }).query() !== null && inView("question 40"),
  ).toBe(false)

  server.pushItem(toolCall(43))
  await expect.element(page.getByText("command 43")).toBeInTheDocument()
  await expect.poll(fromEnd).toBeLessThan(2)
})

const everyFrame = <T,>(read: (frame: number) => T, done: (seen: T[]) => boolean) =>
  new Promise<T[]>((resolve) => {
    const seen: T[] = []
    const step = () => {
      seen.push(read(seen.length))
      if (done(seen)) resolve(seen)
      else requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })

const streamLine = (index: number) =>
  ({
    type: "delta",
    sessionId: "s1",
    itemId: "m42",
    position: 42,
    kind: "message",
    text: `line ${index}\n\n`,
  }) as const

test("while the answer streams in fast, its last line stays in view", async () => {
  const server = makeFakeServer()
  await sendQuestion(server)
  server.pushItem(toolCall(41))
  await expect.poll(fromEnd).toBeLessThan(2)

  const lags = await everyFrame(
    (frame) => {
      server.pushChange(streamLine(frame))
      return fromEnd()
    },
    (seen) => seen.length === 40,
  )

  expect(Math.max(...lags)).toBeLessThan(80)
})

test("while the answer streams in, the view moves at a steady pace", async () => {
  const server = makeFakeServer()
  await sendQuestion(server)
  server.pushItem(toolCall(41))
  await expect.poll(fromEnd).toBeLessThan(2)

  const seen = await everyFrame(
    (frame) => {
      if (frame % 8 === 0) server.pushChange(streamLine(frame / 8))
      return { at: performance.now(), top: scroller().scrollTop }
    },
    (frames) => frames.length === 160,
  )

  // Frames do not all last as long, so the pace is read in pixels per millisecond.
  const paces = seen
    .slice(41)
    .map(({ at, top }, index) => (top - seen[40 + index]!.top) / (at - seen[40 + index]!.at))
  const median = paces.toSorted((a, b) => a - b)[paces.length >> 1]!
  const steady = paces.filter((pace) => pace > median / 1.5 && pace < median * 1.5)
  expect(steady.length).toBeGreaterThan(0.8 * paces.length)
})

test("a turn that ends with a long answer leaves the view at its end, never far from it", async () => {
  const server = makeFakeServer()
  const screen = await sendQuestion(server)
  for (let position = 41; position < 47; position++) server.pushItem(toolCall(position))
  server.pushItem(longAnswer(47))
  await expect.poll(fromEnd).toBeLessThan(2)

  void screen.rerender(sessionView(server, 300, false))
  const lags = await everyFrame(fromEnd, (seen) => seen.length === 30)

  expect(Math.max(...lags)).toBeLessThan(2)
  expect(fromEnd()).toBeLessThan(2)
  expect(inView("line 29")).toBe(true)
})

test("a turn that ends with a short answer stays at the end, its message in view", async () => {
  const server = makeFakeServer()
  const screen = await sendQuestion(server)
  server.pushItem(toolCall(41))
  server.pushItem(message(42))
  await expect.element(page.getByText("message 42", { exact: true })).toBeVisible()
  await expect.poll(fromEnd).toBeLessThan(2)

  void screen.rerender(sessionView(server, 300, false))
  const lags = await everyFrame(fromEnd, (seen) => seen.length === 30)

  expect(Math.max(...lags)).toBeLessThan(2)
  expect(fromEnd()).toBeLessThan(2)
  expect(inView("question 40")).toBe(true)
})

test.each(["inline", "floating"] as const)(
  "when a turn ends, its answer stays where it was drawn while the agent wrote it, with %s rows of actions",
  async (mode) => {
    const server = makeFakeServer()
    setMessageActions(server, mode)
    const screen = await sendQuestion(server)
    server.pushItem(toolCall(41))
    server.pushItem(message(42, "The answer is long enough to wrap. ".repeat(40)))
    await expect.poll(fromEnd).toBeLessThan(2)
    const answer = () => {
      const { left, width, bottom } = page
        .getByText("The answer is long", { exact: false })
        .element()
        .getBoundingClientRect()
      return { left, width, bottom }
    }
    const live = answer()

    await screen.rerender(sessionView(server, 300, false))
    await expect.poll(() => document.querySelector('[data-testid="turn"][data-live]')).toBeNull()

    expect(answer()).toEqual(live)
  },
)

const thinking = (position: number): TranscriptItem => ({
  id: `m${position}`,
  sessionId: "s1",
  position,
  at: 0,
  type: "thinking",
  text: "thinking",
})

// Its steps fold into fewer rows than fill the view.
const longTurn = (): TranscriptItem[] => [
  userMessage(0),
  message(1),
  userMessage(2),
  ...Array.from({ length: 3 * PAGE_SIZE + 30 }, (_, i) =>
    [message, thinking, toolCall, toolCall, toolCall][i % 5]!(i + 3),
  ),
]

test.each([true, false])(
  "scrolling up a turn of several pages reaches its message and the turn before (live: %s)",
  async (live) => {
    const server = makeFakeServer()
    server.seedItems("s1", longTurn())

    await render(
      <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
        <div style={{ position: "relative", height: 900 }}>
          <PluginsProvider plugins={builtinPlugins}>
            <TranscriptView sessionId="s1" live={live} />
          </PluginsProvider>
        </div>
      </RegistryProvider>,
    )
    await expect.element(page.getByTestId("transcript-work")).toBeInTheDocument()

    await vi.waitFor(() => {
      scroller().scrollTop = 0
      expect(page.getByText("question 2", { exact: true }).query()).not.toBeNull()
      expect(page.getByText("question 0", { exact: true }).query()).not.toBeNull()
    })
  },
)
