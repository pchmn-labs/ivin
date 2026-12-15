import { MAX_ATTACHED_FILE_BYTES } from "@ivin/contracts/attached-file"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { draftThumbnails, field, mount, paste, png, transfer } from "./test-composer.tsx"

beforeEach(() => {
  Object.defineProperty(window, "ivin", {
    configurable: true,
    value: {
      pathForFile: (file: File) => (file.name === "web.pdf" ? "" : `/Users/me/${file.name}`),
    },
  })
})

afterEach(() => vi.restoreAllMocks())

const pdf = (name: string) => new File(["%PDF"], name, { type: "application/pdf" })

// Dropped on the transcript's area, outside the composer.
const dropOnPanel = (files: ReadonlyArray<File>) => {
  const target = document.querySelector(".iv-session-view__transcript") ?? document.body
  const dataTransfer = transfer(files)
  for (const type of ["dragenter", "dragover", "drop"])
    target.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }))
}

const dragOverPanel = (type: "dragenter" | "dragleave", files: ReadonlyArray<File>) => {
  const target = document.querySelector(".iv-session-view__transcript") ?? document.body
  const dataTransfer = transfer(files)
  target.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }))
}

const draftFiles = () => page.getByTestId("draft-files").getByRole("button", { name: /^Open / })

test("a file dropped on the session's panel is copied by the server and sent as a block naming the copy", async () => {
  const { server } = await mount()
  server.attachableFiles.set("/Users/me/spec.pdf", 2048)
  await expect.element(field()).toBeVisible()

  dropOnPanel([pdf("spec.pdf"), png("shot.png")])

  await expect.element(draftFiles()).toHaveAccessibleName("Open spec.pdf")
  await expect.element(field().getByRole("img", { name: "File spec.pdf" })).toBeVisible()
  await expect.element(draftThumbnails()).toBeVisible()

  await field().click()
  await userEvent.keyboard("read it{Enter}")
  await expect.poll(() => server.sentMessages.length).toBe(1)
  expect(server.sentMessages[0]!.text).toContain(
    '<attached-file bytes="2048">/data/files/s1/spec.pdf</attached-file>',
  )
  expect(server.sentMessages[0]!.images).toHaveLength(1)
})

test("removing a file's tile takes its block out of the draft", async () => {
  const { server } = await mount()
  server.attachableFiles.set("/Users/me/spec.pdf", 10)
  await expect.element(field()).toBeVisible()
  paste([pdf("spec.pdf")])
  await expect.element(draftFiles()).toBeVisible()

  await page.getByRole("button", { name: "Remove spec.pdf" }).click()

  await expect.element(page.getByTestId("draft-files")).not.toBeInTheDocument()
  expect(field().getByRole("img", { name: "File spec.pdf" }).query()).toBeNull()
})

test("a folder, a file too large, and a file with no copy on disk are refused with a message", async () => {
  const { server } = await mount()
  server.attachableFiles.set("/Users/me/src", "folder")
  await expect.element(field()).toBeVisible()

  dropOnPanel([new File([""], "src")])
  await expect
    .element(page.getByTestId("composer-alert"))
    .toHaveTextContent("src is a folder. Attach the files inside it.")

  const big = new File([new Uint8Array(MAX_ATTACHED_FILE_BYTES + 1)], "dump.bin")
  paste([big])
  await expect
    .element(page.getByTestId("composer-alert"))
    .toHaveTextContent("dump.bin is larger than 50 MB, the most a file can be.")

  paste([pdf("web.pdf")])
  await expect
    .element(page.getByTestId("composer-alert"))
    .toHaveTextContent("web.pdf is not a file on this computer. Save it first, then attach it.")
  expect(page.getByTestId("draft-files").query()).toBeNull()
})

test("while files are dragged over the session's panel, a sheet above the composer says what a drop attaches", async () => {
  await mount()
  await expect.element(field()).toBeVisible()

  dragOverPanel("dragenter", [pdf("a.pdf"), pdf("b.pdf"), png("shot.png")])
  await expect.element(page.getByText("Drop to attach 1 image and 2 files")).toBeVisible()

  dragOverPanel("dragleave", [pdf("a.pdf")])
  await expect.element(page.getByText(/^Drop to attach/)).not.toBeInTheDocument()
})

test("the + button adds the files picked in the system picker to the draft", async () => {
  const { server } = await mount()
  server.attachableFiles.set("/Users/me/spec.pdf", 2048)
  vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (
    this: HTMLInputElement,
  ) {
    this.files = transfer([pdf("spec.pdf")]).files
    this.dispatchEvent(new Event("change"))
  })

  await page.getByRole("button", { name: "Attach files" }).click()

  await expect.element(draftFiles()).toHaveAccessibleName("Open spec.pdf")
})
