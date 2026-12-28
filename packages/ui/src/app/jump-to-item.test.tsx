import { RegistryProvider, useAtomMount } from "@effect/atom-react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { useJumpToItem } from "@ivin/plugin-api/ui"
import { useState } from "react"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import { transcriptOf } from "../modules/transcript/atoms/get-items.ts"
import { message, scroller, toolCall, userMessage } from "../modules/transcript/test-items.ts"
import { TranscriptView } from "../modules/transcript/ui/transcript-view.tsx"
import { PluginsProvider } from "./plugin-host.tsx"

// Turn t is question 3t, a tool call 3t + 1 drawn in the turn's work row, and answer 3t + 2.
const turns = Array.from({ length: 40 }, (_, t) => [
  userMessage(3 * t),
  toolCall(3 * t + 1),
  message(3 * t + 2, `answer ${3 * t + 2}`),
]).flat()

function KeptTranscript() {
  useAtomMount(transcriptOf("s1").list.ids)
  return null
}

function JumpPlugin() {
  const jump = useJumpToItem()
  const [failure, setFailure] = useState<string>()
  const button = (itemId: string) => (
    <button onClick={() => void jump("s1", itemId).then((failure) => setFailure(failure?.text))}>
      {itemId}
    </button>
  )
  return (
    <>
      {button("m73")}
      {button("m4")}
      {button("nowhere")}
      <button onClick={() => void jump("s1", "report", { light: "message" })}>report</button>
      <button onClick={() => void jump("s1", "m71", { light: "message" })}>m71</button>
      {failure && <p>{failure}</p>}
    </>
  )
}

const inTranscript = (text: string) =>
  page.getByTestId("transcript").getByText(text, { exact: true })
// The text of the row whose top edge is at the transcript's.
const rowAtTop = () => {
  const top = scroller().getBoundingClientRect().top
  return [...scroller().querySelectorAll("[data-index]")].find(
    (row) => Math.abs(row.getBoundingClientRect().top - top) < 2,
  )?.textContent
}

const app = (server: ReturnType<typeof makeFakeServer>, shown = true, live = false) => (
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <KeptTranscript />
    <PluginsProvider plugins={builtinPlugins}>
      <JumpPlugin />
      <div style={{ position: "relative", height: 800, width: 1000 }}>
        {shown && <TranscriptView sessionId="s1" live={live} />}
      </div>
    </PluginsProvider>
  </RegistryProvider>
)

const opened = async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns)
  await render(app(server))
  await expect.element(inTranscript("answer 119")).toBeVisible()
  return server
}

test("a plugin brings the transcript to a loaded tool call, at the top of its turn's work row", async () => {
  const server = await opened()
  const pages = server.callsOf("transcript.getItems")

  await page.getByRole("button", { name: "m73" }).click()

  await expect.element(inTranscript("answer 74")).toBeVisible()
  await expect.poll(rowAtTop).toContain("answer 74")
  expect(server.callsOf("transcript.getItems")).toBe(pages)
})

test("a plugin brings the transcript to an item whose page is not loaded, loading it first", async () => {
  await opened()
  expect(inTranscript("answer 5").query()).toBeNull()

  await page.getByRole("button", { name: "m4" }).click()

  await expect.element(inTranscript("answer 5")).toBeVisible()
  await expect.poll(rowAtTop).toContain("answer 5")
})

test("a jump asked while the transcript is not on screen shows the item once it is", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns)
  const screen = await render(app(server, false))

  await page.getByRole("button", { name: "m4" }).click()
  await expect.poll(() => server.callsOf("transcript.getItems")).toBeGreaterThan(0)
  await screen.rerender(app(server))

  await expect.poll(rowAtTop).toContain("answer 5")
})

test("a jump to another session's message unfolds its exchange and shows the message", async () => {
  const server = makeFakeServer()
  const report: TranscriptItem = {
    ...userMessage(0),
    id: "report",
    type: "message",
    role: "user",
    text: "The export is done.",
    images: [],
    steer: false,
    sender: { _tag: "session", sessionId: "s2", title: "Orders" },
  }
  server.seedItems("s1", [report, ...turns.slice(1)])
  await render(app(server))
  await expect.element(inTranscript("answer 119")).toBeVisible()

  await page.getByRole("button", { name: "report" }).click()

  await expect.element(inTranscript("The export is done.")).toBeInViewport()
})

const sessionMessage = (index: number): TranscriptItem => ({
  ...userMessage(index),
  type: "message",
  role: "user",
  text: `report ${index}`,
  images: [],
  steer: false,
  sender: { _tag: "session", sessionId: "s2", title: "Orders" },
})

// Every turn is one another session opened, so they are one exchange and one work row.
const exchanged = turns.map((item, index) => (index % 3 === 0 ? sessionMessage(index) : item))

test("a jump to an answer folded with the work of a later turn unfolds that work", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", exchanged)
  await render(app(server))
  await expect.element(inTranscript("answer 119")).toBeVisible()
  // Drawn on its own until the page that holds the start of its exchange is loaded.
  await expect.element(inTranscript("answer 71")).not.toBeInTheDocument()

  await page.getByRole("button", { name: "m71" }).click()

  await expect.element(inTranscript("answer 71")).toBeInViewport()
})

test("a jump to an answer under the earlier steps of the running turn shows them", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", exchanged)
  await render(app(server, true, true))
  await expect.element(inTranscript("answer 119")).toBeVisible()
  // Drawn on its own until the page that holds the start of its exchange is loaded.
  await expect.element(inTranscript("answer 71")).not.toBeInTheDocument()

  await page.getByRole("button", { name: "m71" }).click()

  await expect.element(inTranscript("answer 71")).toBeInViewport()
})

// Its answer is taller than the view, so the older pages load only once the user scrolls up.
const openedAtTallAnswer = async () => {
  const server = makeFakeServer()
  const lines = Array.from({ length: 80 }, (_, line) => `line ${line}`)
  server.seedItems("s1", [...exchanged, message(120, lines.join("\n\n"))])
  await render(app(server))
  await expect.element(inTranscript("line 79")).toBeVisible()
  await settledScrollTop()
  expect(server.callsOf("transcript.getItems")).toBe(0)
  return server
}

const wheelToTop = () => {
  scroller().dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }))
  scroller().scrollTop = 0
}

test("the older pages of an exchange leave the transcript where the user scrolled", async () => {
  const server = await openedAtTallAnswer()

  wheelToTop()

  await expect.poll(() => server.callsOf("transcript.getItems")).toBeGreaterThan(0)
  await settledScrollTop()
  expect(scroller().scrollTop).toBeLessThan(500)
})

test("the older pages of an unfolded exchange leave it unfolded", async () => {
  await openedAtTallAnswer()

  // Clicked in place: a click by the browser would scroll to the line first and load the pages.
  const line = page.getByRole("button", { name: /^Message from Orders/ }).element()
  if (line instanceof HTMLElement) line.click()
  await expect.element(inTranscript("report 117")).toBeInTheDocument()
  expect(inTranscript("report 69").query()).toBeNull()
  wheelToTop()

  await expect.element(inTranscript("report 69")).toBeInTheDocument()
})

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))

// Rows are still measured after the last one shows, and the transcript keeps to the bottom meanwhile.
const settledScrollTop = async () => {
  let last = -1
  let frames = 0
  while (frames < 5) {
    await nextFrame()
    const top = scroller().scrollTop
    frames = top === last ? frames + 1 : 0
    last = top
  }
  return last
}

test("a plugin gets a failure for an id the transcript does not hold, and the transcript stays where it was", async () => {
  await opened()
  const before = await settledScrollTop()

  await page.getByRole("button", { name: "nowhere" }).click()

  await expect
    .element(page.getByText("This part of the transcript no longer exists."))
    .toBeVisible()
  expect(scroller().scrollTop).toBe(before)
})

test("a jump into a transcript whose first page failed to load gives the failure instead of waiting", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns)
  server.failNextCall("transcript.watchItems")
  await render(app(server, false))

  await page.getByRole("button", { name: "m4" }).click()

  await expect
    .element(page.getByText("The transcript could not be loaded. Try again."))
    .toBeVisible()
})
