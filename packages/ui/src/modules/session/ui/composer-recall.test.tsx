import type { TranscriptItem } from "@ivin/contracts/transcript"
import { afterEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { addSession, draftThumbnails, field, view } from "./test-composer.tsx"

const sent = (
  sessionId: string,
  id: string,
  at: number,
  text: string,
  numbers: number[] = [],
): TranscriptItem => ({
  id,
  sessionId,
  position: at,
  at,
  type: "message",
  role: "user",
  text,
  images: numbers.map((number) => ({ id: `img-${number}`, number, mediaType: "image/png" })),
  steer: false,
})

const fetched: Array<string> = []

const mount = async () => {
  fetched.length = 0
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      fetched.push(url)
      return new Response(new Uint8Array([104, 105]))
    }),
  )
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1", 4)
  addSession(server, "s2")
  server.seedItems("s2", [
    sent("s2", "m1", 1, "first"),
    sent("s2", "m2", 2, "look [Image #2]", [2]),
  ])
  await render(view(server, "s1"))
  await expect.element(page.getByRole("button", { name: /^Run options/ })).toBeVisible()
  await field().click()
  return server
}

const text = () => (field().element() as HTMLElement).innerText.trim()

afterEach(() => vi.unstubAllGlobals())

test("↑ and ↓ walk the messages sent in the project's sessions, with their images renumbered, and ↓ past the newest gives the draft back", async () => {
  await mount()
  await userEvent.keyboard("my draft")

  await userEvent.keyboard("{ArrowUp}")
  await expect.element(field().getByRole("img", { name: "Image #5" })).toBeVisible()
  expect(text()).toContain("look")
  await expect.element(draftThumbnails()).toHaveAccessibleName("View image #5")
  expect(fetched).toEqual(["ivin-image://s2/img-2.png"])

  await userEvent.keyboard("{ArrowUp}")
  await expect.poll(text).toBe("first")
  await userEvent.keyboard("{ArrowUp}")
  await expect.poll(text).toBe("first")

  await userEvent.keyboard("{ArrowDown}")
  await expect.element(field().getByRole("img", { name: "Image #5" })).toBeVisible()
  await userEvent.keyboard("{ArrowDown}")
  await expect.poll(text).toBe("my draft")
  await expect.element(page.getByTestId("draft-images")).not.toBeInTheDocument()
})

test("in a draft of several lines, ↑ moves the caret up to the first line before it recalls a message", async () => {
  await mount()
  await userEvent.keyboard("one{Shift>}{Enter}{/Shift}two{Shift>}{Enter}{/Shift}three")

  await userEvent.keyboard("{ArrowUp}")
  await userEvent.keyboard("{ArrowUp}")
  expect(text()).toBe("one\ntwo\nthree")

  await userEvent.keyboard("{ArrowUp}")
  await expect.element(field().getByRole("img", { name: "Image #5" })).toBeVisible()
})

test("a recalled message comes with the caret at its end, and ↑ and ↓ walk the list from any line of it", async () => {
  const server = await mount()
  addSession(server, "s3")
  server.seedItems("s3", [sent("s3", "m3", 3, "line one\nline two")])

  await userEvent.keyboard("{ArrowUp}")
  await expect.poll(text).toBe("line one\nline two")
  await userEvent.keyboard("!")
  expect(text()).toBe("line one\nline two!")

  await userEvent.keyboard("{Backspace}{ArrowUp}")
  await expect.element(field().getByRole("img", { name: "Image #5" })).toBeVisible()
  await userEvent.keyboard("{ArrowDown}")
  await expect.poll(text).toBe("line one\nline two")
  await userEvent.keyboard("{ArrowDown}")
  await expect.poll(text).toBe("")
})

test("with no message sent in the project, ↑ and ↓ keep moving the caret in the draft", async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1")
  await render(view(server, "s1"))
  await expect.element(page.getByRole("button", { name: /^Run options/ })).toBeVisible()
  await field().click()
  await userEvent.keyboard("one{Shift>}{Enter}{/Shift}two")

  await userEvent.keyboard("{ArrowUp}{ArrowUp}")
  await expect.poll(() => server.callsOf("transcript.listSentMessages")).toBe(1)
  await userEvent.keyboard("{ArrowDown}!")
  expect(text()).toBe("one\ntwo!")
})

test("a recalled message the user changes is their draft: ↓ keeps it, and ↑ starts again from the newest", async () => {
  await mount()
  await userEvent.keyboard("{ArrowUp}")
  await expect.element(field().getByRole("img", { name: "Image #5" })).toBeVisible()
  await userEvent.keyboard("{ArrowUp}")
  await expect.poll(text).toBe("first")

  await userEvent.keyboard("{End} edited{ArrowDown}")
  expect(text()).toBe("first edited")

  await userEvent.keyboard("{Home}{ArrowUp}")
  await expect.element(field().getByRole("img", { name: "Image #5" })).toBeVisible()
  await userEvent.keyboard("{ArrowDown}{ArrowDown}")
  await expect.poll(text).toBe("first edited")
})

test("a recalled message sent and given back by Escape comes back with the caret at its end", async () => {
  const server = await mount()
  server.setStatus("s1", "working")
  await expect.element(page.getByTestId("composer-session-status")).toHaveTextContent("Working")
  await userEvent.keyboard("{ArrowUp}{ArrowUp}")
  await expect.poll(text).toBe("first")
  await userEvent.keyboard("{Enter}")
  await expect.poll(text).toBe("")

  await userEvent.keyboard("{Escape}")
  await expect.poll(text).toBe("first")
  await userEvent.keyboard("!")
  expect(text()).toBe("first!")
})

test("when the sent messages cannot be loaded, the composer says so, keeps the draft, and Retry recalls", async () => {
  const server = await mount()
  server.failNextCall("transcript.listSentMessages")
  await userEvent.keyboard("kept{ArrowUp}")

  const alert = page.getByRole("alert")
  await expect.element(alert.getByText("Your sent messages could not be loaded.")).toBeVisible()
  expect(text()).toBe("kept")

  await alert.getByRole("button", { name: "Retry" }).click()
  await expect.element(field().getByRole("img", { name: "Image #5" })).toBeVisible()
  await expect.element(alert).not.toBeInTheDocument()
})

test("an image that cannot be read is left out, and the composer says so", async () => {
  await mount()
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 404 })),
  )

  await userEvent.keyboard("{ArrowUp}")

  await expect
    .element(page.getByTestId("composer-alert"))
    .toHaveTextContent("An image of this message could not be read, so it was left out.")
  await expect.poll(text).toBe("look")
})

test("two presses of ↑ while the list loads step back two messages", async () => {
  const server = await mount()
  const list = server.holdNextCall("transcript.listSentMessages")

  await userEvent.keyboard("{ArrowUp}{ArrowUp}")
  list.release()

  await expect.poll(text).toBe("first")
})

test("a failure to load the list goes away once the user changes the draft", async () => {
  const server = await mount()
  server.failNextCall("transcript.listSentMessages")
  await userEvent.keyboard("{ArrowUp}")
  await expect.element(page.getByText("Your sent messages could not be loaded.")).toBeVisible()

  await userEvent.keyboard("x")

  await expect
    .element(page.getByText("Your sent messages could not be loaded."))
    .not.toBeInTheDocument()
})
