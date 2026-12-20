import { RegistryProvider, useAtomMount } from "@effect/atom-react"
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
import { transcriptOf } from "../atoms/get-items.ts"
import { fromEnd, message, scroller, userMessage } from "../test-items.ts"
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

// Turn t is question 2t and its answer 2t + 1; 45 turns fill more than one page.
const turns = (count = 45, extra = "") =>
  Array.from({ length: count }, (_, t) => [
    userMessage(2 * t),
    message(2 * t + 1, `answer ${2 * t}${extra}`),
  ]).flat()

function KeptTranscript() {
  useAtomMount(transcriptOf("s1").list.ids)
  return null
}

const view = (server: ReturnType<typeof makeFakeServer>, shown = true, width = 1000) => (
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <KeptTranscript />
    <div style={{ position: "relative", height: 800, width }}>
      <PluginsProvider plugins={builtinPlugins}>
        {shown && <TranscriptView sessionId="s1" />}
      </PluginsProvider>
    </div>
  </RegistryProvider>
)

const inTranscript = (text: string) =>
  page.getByTestId("transcript").getByText(text, { exact: true })
const marks = () => page.getByTestId("message-marks").getByRole("option")
const litMark = () =>
  document.querySelector('[data-testid="message-marks"] [aria-selected="true"]')?.ariaLabel

// The message's top edge, from the transcript's.
const fromTop = (text: string) =>
  inTranscript(text).element().getBoundingClientRect().top - scroller().getBoundingClientRect().top

const openedAfterTabSwitch = async (server: ReturnType<typeof makeFakeServer>) => {
  const screen = await render(view(server))
  await expect.element(inTranscript("answer 88")).toBeVisible()
  await screen.rerender(view(server, false))
  await expect.element(page.getByTestId("transcript")).not.toBeInTheDocument()
  await screen.rerender(view(server))
  await expect.element(inTranscript("answer 88")).toBeVisible()
  await expect.poll(() => marks().all().length).toBe(45)
  return screen
}

test("after a tab switch the column shows every user message, and clicking the first shows it at the top", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns())
  await openedAfterTabSwitch(server)
  expect(inTranscript("question 0").query()).toBeNull()
  expect(litMark()).toBe("question 88")

  await marks().first().click()

  await expect.element(inTranscript("question 0")).toBeVisible()
  await vi.waitFor(() => expect(Math.abs(fromTop("question 0"))).toBeLessThan(24))
  await expect.poll(litMark).toBe("question 0")
})

test("clicking the mark of a loaded message scrolls to it, and the lit mark follows the scroll", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns(10))
  await render(view(server))
  await expect.poll(() => marks().all().length).toBe(10)

  await marks().nth(1).click()

  await vi.waitFor(() => expect(Math.abs(fromTop("question 2"))).toBeLessThan(24))
  await expect.poll(litMark).toBe("question 2")
  await page.getByTestId("transcript").wheel({ delta: { y: 10_000 } })
  await expect.poll(litMark).toBe("question 18")
})

test("the lit mark stays on the message the reader is on when an older page loads above it", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns())
  await openedAfterTabSwitch(server)
  const pages = server.callsOf("transcript.getItems")

  scroller().dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }))
  scroller().scrollTop = 0
  await vi.waitFor(() => expect(server.callsOf("transcript.getItems")).toBeGreaterThan(pages))
  await expect.element(inTranscript("answer 38")).toBeInTheDocument()

  // The question of the first row whose top shows or that reaches a third of the view: "answer 2t" belongs to "question 2t".
  const atTop = () => {
    const view = scroller().getBoundingClientRect()
    const line = view.top + view.height / 3
    const row = [...scroller().querySelectorAll("[data-index]")].find((element) => {
      const box = element.getBoundingClientRect()
      return box.bottom > view.top && (box.top >= view.top - 1 || box.bottom > line)
    })
    return (row as HTMLElement | undefined)?.innerText
      .match(/(?:question|answer) \d+/)?.[0]
      .replace("answer", "question")
  }
  await expect.poll(atTop).toBeDefined()
  await expect.poll(() => litMark() === atTop()).toBe(true)
})

test("a jump whose page fails to load says so beside the column and leaves the transcript where it was, and Retry jumps", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns())
  await openedAfterTabSwitch(server)
  const before = scroller().scrollTop
  server.failNextCall("transcript.getItems")

  await marks().first().click()

  await expect.element(page.getByText("The message could not be loaded.")).toBeVisible()
  expect(scroller().scrollTop).toBe(before)
  await page.getByRole("button", { name: "Retry" }).click()
  await expect.element(inTranscript("question 0")).toBeVisible()
  await expect.element(page.getByText("The message could not be loaded.")).not.toBeInTheDocument()
})

test("a jump while the agent streams an answer keeps the transcript on the message", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns(7, "\n\nmore"))
  await render(view(server))
  await expect.poll(() => marks().all().length).toBe(7)

  await marks().nth(2).click()
  await vi.waitFor(() => expect(Math.abs(fromTop("question 4"))).toBeLessThan(24))
  const top = fromTop("question 4")
  for (let lines = 10; lines <= 30; lines += 10) {
    const height = scroller().scrollHeight
    server.pushItem(message(20, "more of the answer\n\n".repeat(lines)))
    await expect.poll(() => scroller().scrollHeight).toBeGreaterThan(height)
    expect(Math.abs(fromTop("question 4") - top)).toBeLessThan(1)
  }
  expect(fromEnd()).toBeGreaterThan(0)
})

test("the column is one tab stop: the arrows show each message's card, Enter jumps and Escape closes the card", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns(20))
  await render(view(server))
  await expect.poll(() => marks().all().length).toBe(20)

  page.getByRole("listbox", { name: "Jump to a message" }).element().focus()
  await userEvent.keyboard("{ArrowUp}".repeat(15))

  const card = page.getByTestId("message-card")
  await expect.element(card.getByText("question 8")).toBeVisible()
  await expect.element(card.getByText("answer 8")).toBeVisible()
  await userEvent.keyboard("{Enter}")
  await vi.waitFor(() => expect(Math.abs(fromTop("question 8"))).toBeLessThan(24))
  await userEvent.keyboard("{Escape}")
  await expect.element(card).not.toBeInTheDocument()
})

test("moving the pointer from mark to mark keeps the one card open and moves it to the hovered message", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns(10))
  await render(view(server))
  await expect.poll(() => marks().all().length).toBe(10)
  const card = page.getByTestId("message-card")

  await marks().nth(2).hover()
  await expect.element(card.getByText("question 4")).toBeVisible()
  const shown = card.element()
  const top = shown.getBoundingClientRect().top
  await marks().nth(3).hover()

  await expect.element(card.getByText("question 6")).toBeVisible()
  expect(card.element()).toBe(shown)
  await vi.waitFor(() => expect(shown.getBoundingClientRect().top).toBeGreaterThan(top))
})

test("the column shows from the session's second user message", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns(1))
  await render(view(server))
  await expect.element(inTranscript("answer 0")).toBeVisible()
  expect(page.getByTestId("message-marks").query()).toBeNull()

  server.pushItem(userMessage(2))

  await expect.poll(() => marks().all().length).toBe(2)
})

test("the side opens while the pointer is near the transcript's right edge at any height, or the keyboard focus is in it", async () => {
  const server = makeFakeServer()
  server.seedItems("s1", turns(10))
  await render(view(server, true, 400))
  await expect.poll(() => marks().all().length).toBe(10)
  const column = page.getByRole("listbox", { name: "Jump to a message" })
  const opened = () =>
    getComputedStyle(column.element().querySelector(".iv-message-marks__mark")!).width === "12px"

  await page.getByTestId("transcript").hover()
  await expect.poll(opened).toBe(false)
  await page.getByTestId("transcript").hover({ position: { x: 380, y: 780 } })
  await expect.poll(opened).toBe(true)
  await page.getByTestId("transcript").hover()
  await expect.poll(opened).toBe(false)

  column.element().focus()
  await userEvent.keyboard("{Shift}")
  await expect.poll(opened).toBe(true)
})
