import { RegistryProvider } from "@effect/atom-react"
import { DateTime } from "effect"
import { expect, test, vi, type TestContext } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import { makeTestSession } from "../core/test-session.ts"
import { App } from "./app.tsx"

// Shared CI runners render the backdrop blur on CPU at 19-36 fps; a real stall falls well below 15.
const MIN_FPS = 15
const TURNS = 25
const STREAMED_TOKENS = 2_000
const TOKENS_PER_FRAME = 25
const SESSION = "s1"
const project = "/dev/shop"
const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))

const itemFields = (id: string, position: number) => ({
  id,
  sessionId: SESSION,
  position,
  at: position * 1000,
})

const answer = (turn: number) =>
  [
    `## Step ${turn}: what changed`,
    `The transcript keeps every row in an atom of its own, so turn ${turn} only re-renders the rows it touches.`,
    "- One item.\n- Another item.",
    "```ts",
    `export const turn${turn} = 1`,
    "```",
  ].join("\n\n")

const transcript = (turns: number): Array<TranscriptItem> => {
  const items: Array<TranscriptItem> = []
  for (let turn = 0; turn < turns; turn++) {
    items.push({
      ...itemFields(`u${turn}`, items.length),
      type: "message",
      role: "user",
      text: `Question ${turn}: why does the list jump when a row grows?`,
      images: [],
      steer: false,
    })
    items.push({
      ...itemFields(`a${turn}`, items.length),
      type: "message",
      role: "assistant",
      text: answer(turn),
      images: [],
      steer: false,
    })
  }
  return items
}

const streamedTokens = () => {
  const tokens: string[] = []
  for (let section = 0; tokens.length < STREAMED_TOKENS; section++) {
    tokens.push(...`## Part ${section}\n\nEach part adds a block.\n\n`.split(/(?<=\s)/))
  }
  tokens.push("The end of the streamed answer.")
  return tokens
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

const expectFps = async (annotate: TestContext["annotate"], what: string, fps: number) => {
  await annotate(`${what}: ${fps.toFixed(1)} fps`)
  expect(fps, `${what} ran at ${fps.toFixed(1)} fps`).toBeGreaterThanOrEqual(MIN_FPS)
}

test(
  "streaming an answer behind the open palette keeps the frame rate, blur included",
  { timeout: 120_000 },
  async ({ annotate }) => {
    await page.viewport(1280, 800)
    const server = makeFakeServer({
      project: { path: project, name: "shop", lastOpenedAt: DateTime.makeUnsafe(0) },
    })
    server.sessions.set(
      SESSION,
      makeTestSession({
        id: SESSION,
        title: "Streaming session",
        projectPath: project,
        workingFolder: project,
        status: "working",
      }),
    )
    const items = transcript(TURNS)
    const lastTurn: TranscriptItem = {
      ...itemFields("u-live", items.length),
      type: "message",
      role: "user",
      text: "Explain the whole change, with code",
      images: [],
      steer: false,
    }
    server.seedItems(SESSION, [...items, lastTurn])
    server.openTab(SESSION)
    await render(
      <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
        <App plugins={builtinPlugins} />
      </RegistryProvider>,
    )
    await expect.element(page.getByText("Explain the whole change, with code")).toBeVisible()
    await userEvent.keyboard(`{${mod}>}{Shift>}p{/Shift}{/${mod}}`)
    const field = page.getByRole("combobox", { name: "Search sessions and commands" })
    await expect.element(field).toHaveFocus()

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

    await vi.waitFor(
      () => expect(page.getByText("The end of the streamed answer.").query()).not.toBeNull(),
      { timeout: 100, interval: 16 },
    )
    await expect.element(page.getByText("The end of the streamed answer.")).toBeInViewport()
    await expectFps(annotate, "streaming behind the palette", fps)
  },
)
