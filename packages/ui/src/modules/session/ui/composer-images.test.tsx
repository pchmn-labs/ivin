import { RegistryContext } from "@effect/atom-react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import type { FakeServer } from "../../../core/fake-server/types.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { makeRegistry } from "../../../core/test-registry.ts"
import { deletedImageIdsAtom } from "../../transcript/atoms/delete-images.ts"
import { SessionView } from "./session-view.tsx"
import {
  draftThumbnails,
  field,
  mount,
  paste,
  png,
  transfer,
  view,
  addSession,
} from "./test-composer.tsx"

const drop = (files: ReadonlyArray<File>) => {
  const target = field().element()
  const dataTransfer = transfer(files)
  for (const type of ["dragenter", "dragover", "drop"])
    target.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }))
}

test("dropped images each get a thumbnail and a marker, numbered after the session's last image", async () => {
  await mount({ lastImageNumber: 4 })
  await expect.element(field()).toBeVisible()
  drop([png("a.png"), png("b.png")])

  await expect.poll(() => draftThumbnails().elements().length).toBe(2)
  await expect.element(field().getByRole("img", { name: "Image #5" })).toBeVisible()
  await expect.element(field().getByRole("img", { name: "Image #6" })).toBeVisible()
})

test("an image too large is refused with a message next to the composer", async () => {
  await mount()
  await expect.element(field()).toBeVisible()
  paste([new File([new Uint8Array(6 * 1024 * 1024)], "big.png", { type: "image/png" })])
  await expect
    .element(page.getByTestId("composer-alert"))
    .toHaveTextContent("big.png is 6 MB; Claude takes images up to 5 MB.")
  expect(page.getByTestId("draft-images").query()).toBeNull()
})

test("a draft's images and text survive a session switch", async () => {
  const { server, screen } = await mount()
  addSession(server, "s2")
  await field().click()
  await userEvent.keyboard("keep ")
  paste([png("shot.png")])
  await expect.element(draftThumbnails()).toBeVisible()

  await screen.rerender(view(server, "s2"))
  await expect.element(page.getByTestId("draft-images")).not.toBeInTheDocument()
  await screen.rerender(view(server, "s1"))

  await expect.element(draftThumbnails()).toHaveAccessibleName("View image #1")
  await expect.element(field().getByRole("img", { name: "Image #1" })).toBeVisible()
  expect((field().element() as HTMLElement).innerText).toContain("keep")
})

const seedTranscript = (server: FakeServer) => {
  const message = (
    id: string,
    position: number,
    text: string,
    numbers: number[],
  ): TranscriptItem => ({
    id,
    sessionId: "s1",
    position,
    at: 0,
    type: "message",
    role: "user",
    text,
    images: numbers.map((number) => ({ id: `img-${number}`, number, mediaType: "image/png" })),
    steer: false,
  })
  server.seedItems("s1", [
    message("m1", 0, "the card overflows [Image #1]", [1]),
    message("m2", 1, "a test fails [Image #2] and the chart [Image #3]", [2, 3]),
  ])
}

test("a sent image opens full screen; the arrows move through the session's images and Escape returns to the thumbnail of the image it closes on", async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1", 3)
  seedTranscript(server)
  await render(view(server, "s1"))

  // The bubble shows its thumbnails before the markers in its text.
  await page.getByRole("button", { name: "View image #1" }).first().click()
  const viewer = page.getByRole("dialog")
  await expect.element(viewer.getByRole("heading")).toHaveTextContent("Image #1 · 1 of 3")
  await expect.element(viewer.getByText("From your message: “the card overflows”")).toBeVisible()

  await userEvent.keyboard("{ArrowRight}")
  await expect.element(viewer.getByRole("heading")).toHaveTextContent("Image #2 · 2 of 3")
  await userEvent.keyboard("{ArrowRight}")
  await userEvent.keyboard("{ArrowRight}")
  await expect.element(viewer.getByRole("heading")).toHaveTextContent("Image #3 · 3 of 3")
  await userEvent.keyboard("{ArrowLeft}")
  await expect.element(viewer.getByRole("heading")).toHaveTextContent("Image #2 · 2 of 3")

  await userEvent.keyboard("{Escape}")
  await expect.element(viewer).not.toBeInTheDocument()
  await expect.element(page.getByRole("button", { name: "View image #2" }).first()).toHaveFocus()
})

test("the thumbnails of a sent image load its thumbnail file, the full-screen view the image itself", async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1", 3)
  seedTranscript(server)
  await render(view(server, "s1"))
  const thumbnail = "ivin-image://s1/img-1.png?thumbnail"
  const sources = (selector: string) =>
    [...document.querySelectorAll(`${selector} img`)].map((image) => image.getAttribute("src"))

  await expect.poll(() => sources(".iv-message-images")).toContain(thumbnail)
  await expect.poll(() => sources(".iv-image-marker")).toContain(thumbnail)
  await page.getByRole("button", { name: "View image #1" }).first().click()

  const viewer = page.getByRole("dialog").element()
  await expect
    .poll(() => viewer.querySelector(".iv-image-viewer__image")?.getAttribute("src"))
    .toBe("ivin-image://s1/img-1.png")
  await expect.poll(() => sources(".iv-image-viewer__strip")).toContain(thumbnail)
})

test("an image in an agent's answer opens alone full screen, and Escape returns to it", async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1", 0)
  server.seedItems("s1", [
    {
      id: "a1",
      sessionId: "s1",
      position: 0,
      at: 0,
      type: "message",
      role: "assistant",
      text: "Here is the screen:\n\n![The tab bar](/tmp/shots/tab%20bar.png)",
      images: [],
      steer: false,
    },
  ])
  await render(view(server, "s1"))

  const image = page.getByRole("button", { name: "Open image: The tab bar" })
  await image.click()
  const viewer = page.getByRole("dialog")
  await expect.element(viewer.getByRole("heading")).toHaveTextContent("tab bar.png")
  await expect.element(viewer.getByText("The tab bar")).toBeVisible()
  await expect.element(viewer.getByRole("button", { name: "Next image" })).not.toBeInTheDocument()

  await userEvent.keyboard("{Escape}")
  await expect.element(viewer).not.toBeInTheDocument()
  await expect.element(image).toHaveFocus()
})

test("the full-screen view draws the images of its strip only near its view, and takes out those far from it", async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1", 80)
  const numbers = Array.from({ length: 80 }, (_, i) => i + 1)
  server.seedItems("s1", [
    {
      id: "m1",
      sessionId: "s1",
      position: 0,
      at: 0,
      type: "message",
      role: "user",
      text: numbers.map((n) => `[Image #${n}]`).join(" "),
      images: numbers.map((number) => ({ id: `img-${number}`, number, mediaType: "image/png" })),
      steer: false,
    },
  ])
  await render(view(server, "s1"))

  await page.getByRole("button", { name: "View image #1" }).first().click()
  await expect
    .element(page.getByRole("dialog").getByRole("heading"))
    .toHaveTextContent("Image #1 · 1 of 80")

  const strip = page.getByRole("dialog").element().querySelector(".iv-image-viewer__strip")!
  const drawn = (id: string) => strip.querySelector(`[data-image-id="${id}"] img`) !== null
  await vi.waitFor(() => expect(drawn("img-1")).toBe(true))
  expect(strip.querySelectorAll("button")).toHaveLength(80)
  expect(strip.querySelectorAll("img").length).toBeLessThan(40)

  strip.scrollLeft = strip.scrollWidth
  await vi.waitFor(() => expect(drawn("img-80")).toBe(true))
  await vi.waitFor(() => expect(drawn("img-1")).toBe(false))
})

test("a deleted image keeps its place in the message and says it was deleted in the full-screen view", async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1", 2)
  server.seedItems("s1", [
    {
      id: "m1",
      sessionId: "s1",
      position: 0,
      at: 0,
      type: "message",
      role: "user",
      text: "the card overflows [Image #1] and [Image #2]",
      images: [
        { id: "img-1", number: 1, mediaType: "image/png", deleted: true },
        { id: "img-2", number: 2, mediaType: "image/png" },
      ],
      steer: false,
    },
  ])
  await render(view(server, "s1"))

  const thumbnail = page.getByRole("button", { name: "Image #1, deleted" }).first()
  await expect.element(thumbnail.getByText("Deleted", { exact: true })).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Image #1, deleted" }).last()).toBeVisible()
  expect(thumbnail.element().querySelector("img")).toBeNull()
  expect(document.querySelector(".iv-message-text")?.textContent).toBe(
    "the card overflows #1 and #2",
  )

  await thumbnail.click()
  const viewer = page.getByRole("dialog")
  await expect.element(viewer.getByRole("heading")).toHaveTextContent("Image #1 · 1 of 2")
  await expect.element(viewer.getByText("Image #1 was deleted")).toBeVisible()
  await userEvent.keyboard("{ArrowRight}")
  await expect.element(viewer.getByRole("heading")).toHaveTextContent("Image #2 · 2 of 2")
  await expect.element(viewer.getByText("Image #1 was deleted")).not.toBeInTheDocument()
})

test("an image deleted from the settings while its transcript is loaded shows as deleted at once", async () => {
  const server = makeFakeServer()
  server.openProject("/p")
  addSession(server, "s1", 3)
  seedTranscript(server)
  const registry = makeRegistry([[serverClientLayerAtom, server.layer]])
  await render(
    <RegistryContext.Provider value={registry}>
      <PluginsProvider plugins={builtinPlugins}>
        <SessionView projectPath="/p" sessionId="s1" />
      </PluginsProvider>
    </RegistryContext.Provider>,
  )
  await expect.element(page.getByRole("button", { name: "View image #2" }).first()).toBeVisible()

  registry.set(deletedImageIdsAtom, new Map([["img-2", true]]))

  await expect
    .element(page.getByRole("button", { name: "Image #2, deleted" }).first())
    .toBeVisible()
  await expect.element(page.getByRole("button", { name: "View image #3" }).first()).toBeVisible()
})

test("a right click on the full-screen image copies it to the clipboard as a PNG, and the arrows stay in its menu", async () => {
  const write = vi.spyOn(navigator.clipboard, "write").mockResolvedValue()
  await mount()
  await expect.element(field()).toBeVisible()
  paste([png("a.png"), png("b.png")])
  await draftThumbnails().first().click()
  await expect.element(page.getByRole("dialog")).toBeVisible()
  const image = page.getByRole("dialog").element().querySelector(".iv-image-viewer__image")!
  image.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))
  await expect.poll(() => document.activeElement?.closest('[role="menu"]')).toBeTruthy()
  await userEvent.keyboard("{ArrowRight}")
  // The open menu hides the dialog from the accessibility tree.
  expect(document.querySelector(".iv-image-viewer__title")?.textContent).toContain("1 of 2")
  await page.getByRole("menuitem", { name: "Copy image" }).click()

  await expect.poll(() => write.mock.calls.length).toBe(1)
  const [item] = write.mock.calls[0]![0]
  const blob = await item!.getType("image/png")
  expect(blob.type).toBe("image/png")
  expect(blob.size).toBeGreaterThan(0)
  write.mockRestore()
})
