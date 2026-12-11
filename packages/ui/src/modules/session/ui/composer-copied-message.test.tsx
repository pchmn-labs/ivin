import { pastedBlock } from "@ivin/contracts/pasted-text"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { afterEach, expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { PIXEL, addSession, draftThumbnails, field, view } from "./test-composer.tsx"

const sent: TranscriptItem = {
  id: "m1",
  sessionId: "s1",
  position: 0,
  at: 0,
  type: "message",
  role: "user",
  text: `the card <overflows> [Image #1]\nand [Image #2] too ${pastedBlock("log\n".repeat(30))}`,
  images: [
    { id: "i1", number: 1, mediaType: "image/png" },
    { id: "i2", number: 2, mediaType: "image/png" },
  ],
  steer: false,
}

const pasteData = (text: string, html: string) => {
  const data = new DataTransfer()
  data.setData("text/plain", text)
  data.setData("text/html", html)
  field()
    .element()
    .dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
    )
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test("a message copied with its images and pasted into another session's composer brings them back at their places, renumbered", async () => {
  const copied: Array<{ text: string; html: string }> = []
  vi.spyOn(navigator.clipboard, "write").mockImplementation(async ([item]) => {
    const read = async (type: string) => (await item!.getType(type)).text()
    copied.push({ text: await read("text/plain"), html: await read("text/html") })
  })
  const bytes = Uint8Array.from(atob(PIXEL), (c) => c.charCodeAt(0))
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(bytes)),
  )
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1", 2)
  addSession(server, "s2", 4)
  server.seedItems("s1", [sent])
  const screen = await render(view(server, "s1"))

  await page.getByRole("button", { name: "Copy" }).first().click()
  await expect.poll(() => copied.length).toBe(1)
  await screen.rerender(view(server, "s2"))
  await field().click()
  pasteData(copied[0]!.text, copied[0]!.html)

  await expect.poll(() => draftThumbnails().elements().length).toBe(2)
  await expect.element(field().getByRole("img", { name: "Image #5" })).toBeVisible()
  await expect.element(field().getByRole("img", { name: "Image #6" })).toBeVisible()
  expect((field().element() as HTMLElement).innerText.replace(/\s+/g, " ").trim()).toMatch(
    /^the card <overflows> #5 and #6 too Pasted text/,
  )

  await page.getByRole("button", { name: "Send" }).click()
  await vi.waitFor(() => expect(server.sentMessages).toHaveLength(1))
  expect(server.sentMessages[0]).toMatchObject({
    text: `the card <overflows> [Image #5]\nand [Image #6] too ${pastedBlock("log\n".repeat(30))}`,
  })
  expect(server.sentMessages[0]!.images?.map((image) => [image.number, image.base64])).toEqual([
    [5, PIXEL],
    [6, PIXEL],
  ])
})

test("pasted HTML ivin did not write, even with an image as data, keeps the usual paste of its text", async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1")
  await render(view(server, "s1"))
  await field().click()

  pasteData(
    "plain words",
    `<b>rich</b> <img src="data:image/png;base64,${PIXEL}" alt="icon"> words`,
  )

  await expect.poll(() => (field().element() as HTMLElement).innerText.trim()).toBe("plain words")
  expect(page.getByTestId("draft-images").query()).toBeNull()
})
