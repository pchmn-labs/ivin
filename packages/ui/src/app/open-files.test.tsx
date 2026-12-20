import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { firePointer } from "../core/components/drag-reorder/test-pointer.ts"
import {
  code,
  fileTab,
  item,
  mount,
  makeServer,
  project,
  sessionTab,
  showFiles,
  card,
} from "./open-files-test-helpers.tsx"
import { fileView, seedSubViews } from "./test-app.tsx"

beforeEach(async () => {
  localStorage.clear()
  await page.viewport(1400, 800)
})
afterEach(() => localStorage.clear())

test("files opened from the tree show beside the chat, each in a tab of its own; the last opened is selected, and a tab selects its file", async () => {
  const server = makeServer()
  await mount(server)
  await showFiles()
  await item("README.md").click()

  await expect.element(fileTab("README.md")).toHaveAttribute("aria-selected", "true")
  await expect.element(code("README.md")).toHaveTextContent("# Shop")
  expect(server.subViews.get("s1")?.subViews).toEqual([
    { view: "files/file", params: { path: "README.md" } },
  ])

  await item("src").click()
  await item("main.ts").click()
  await expect.element(fileTab("main.ts")).toHaveAttribute("aria-selected", "true")
  await expect.element(code("main.ts")).toHaveTextContent('export const shop = "open"')
  await fileTab("README.md").click()
  await expect.element(code("README.md")).toHaveTextContent("# Shop")
  await expect.element(fileTab("main.ts")).toHaveAttribute("aria-selected", "false")
})

test("the arrow keys move between the open files", async () => {
  const server = makeServer()
  seedSubViews(server, ["README.md", "logo.png"].map(fileView))
  await mount(server)
  await fileTab("logo.png").click()

  await userEvent.keyboard("{ArrowLeft}")
  await expect.element(fileTab("README.md")).toHaveAttribute("aria-selected", "true")
  await expect.element(fileTab("README.md")).toHaveFocus()
})

test("dragging a file's tab moves it in the row, and the server keeps the new order", async () => {
  const server = makeServer()
  seedSubViews(server, ["README.md", "logo.png"].map(fileView))
  await mount(server)
  await expect.element(fileTab("logo.png")).toHaveAttribute("aria-selected", "true")

  const frame = fileTab("logo.png").element().closest<HTMLElement>("[data-reorder-item]")!
  const start = frame.getBoundingClientRect().left + 10
  firePointer(frame, "pointerdown", { clientX: start })
  firePointer(window, "pointermove", { clientX: start - 400 })
  firePointer(window, "pointerup", { clientX: start - 400 })

  await vi.waitFor(() =>
    expect(server.subViews.get("s1")?.subViews).toEqual(["logo.png", "README.md"].map(fileView)),
  )
  await expect.element(fileTab("logo.png")).toHaveAttribute("aria-selected", "true")
})

test("closing a file selects its neighbour, and closing the last one closes the card", async () => {
  const server = makeServer()
  seedSubViews(server, ["README.md", "logo.png"].map(fileView))
  await mount(server)
  await expect.element(fileTab("logo.png")).toHaveAttribute("aria-selected", "true")

  await page.getByRole("button", { name: "Close logo.png", includeHidden: true }).click()
  await expect.element(fileTab("logo.png")).not.toBeInTheDocument()
  await expect.element(fileTab("README.md")).toHaveAttribute("aria-selected", "true")

  await page.getByRole("button", { name: "Close README.md", includeHidden: true }).click()
  await expect.element(card()).not.toBeInTheDocument()
  expect(server.subViews.get("s1")?.subViews).toEqual([])
})

test("a large file and a binary file say why they are not shown", async () => {
  const server = makeServer()
  seedSubViews(server, ["bundle.js", "logo.png"].map(fileView), { selected: fileView("bundle.js") })
  await mount(server)
  await expect
    .element(card().getByText("bundle.js is 3 MB, over the 2 MB ivin shows, so it is not shown."))
    .toBeVisible()
  await fileTab("logo.png").click()
  await expect
    .element(card().getByText("logo.png is a binary file, so it is not shown."))
    .toBeVisible()
})

test("a file that is gone says so in its place, and Retry reads it again", async () => {
  const server = makeServer()
  seedSubViews(server, [fileView("gone.ts")])
  await mount(server)

  await expect
    .element(card().getByText("gone.ts no longer exists. Retry once it is back."))
    .toBeVisible()
  server.files.set(`${project}/gone.ts`, { kind: "text", text: "back()\n" })
  await card().getByRole("button", { name: "Retry" }).click()
  await expect.element(code("gone.ts")).toHaveTextContent("back()")
})

test("a file that cannot be read says to check its permissions", async () => {
  const server = makeServer()
  server.files.set(`${project}/gone.ts`, "unreadable")
  seedSubViews(server, [fileView("gone.ts")])
  await mount(server)
  await expect
    .element(card().getByText("gone.ts could not be read. Check its permissions, then retry."))
    .toBeVisible()
})

test("switching sessions and back keeps the open files and the selected one", async () => {
  const server = makeServer()
  seedSubViews(server, ["README.md", "logo.png"].map(fileView), { selected: fileView("README.md") })
  await mount(server)
  await expect.element(code("README.md")).toHaveTextContent("# Shop")

  await sessionTab("Fix the cart").getByRole("tab").click()
  await expect.element(card()).not.toBeInTheDocument()
  await sessionTab("Checkout flow").getByRole("tab").click()
  await expect.element(fileTab("README.md")).toHaveAttribute("aria-selected", "true")
  await expect.element(fileTab("logo.png")).toBeVisible()
  await expect.element(code("README.md")).toHaveTextContent("# Shop")
})

test("the open files are back at launch, from the server", async () => {
  const server = makeServer()
  server.subViews.set("s1", {
    sessionId: "s1",
    subViews: [
      { view: "files/file", params: { path: "README.md" } },
      { view: "files/file", params: { path: "src/main.ts" } },
    ],
    selected: { view: "files/file", params: { path: "src/main.ts" } },
    fullWidth: false,
    sessionTabSelected: false,
  })
  await mount(server)
  await expect.element(fileTab("main.ts")).toHaveAttribute("aria-selected", "true")
  await expect.element(fileTab("README.md")).toBeVisible()
  await expect.element(code("main.ts")).toHaveTextContent('export const shop = "open"')
})

test("a file opened with Enter in the tree keeps the focus in the tree", async () => {
  await mount(makeServer())
  await showFiles()
  await expect.element(item("README.md")).toBeVisible()
  ;(page.getByRole("tree", { name: "Files" }).element() as HTMLElement).focus()
  await userEvent.keyboard("{End}{Enter}")
  await expect.element(code("README.md")).toHaveTextContent("# Shop")
  await expect.element(page.getByRole("tree", { name: "Files" })).toHaveFocus()
})

const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"

test("the Close file keybinding closes the selected file", async () => {
  const server = makeServer()
  seedSubViews(server, ["README.md", "logo.png"].map(fileView))
  await mount(server)
  await expect.element(fileTab("logo.png")).toHaveAttribute("aria-selected", "true")

  await userEvent.keyboard(`{${mod}>}{Shift>}w{/Shift}{/${mod}}`)
  await expect.element(fileTab("logo.png")).not.toBeInTheDocument()
  await expect.element(fileTab("README.md")).toHaveAttribute("aria-selected", "true")
})

test("a close that fails keeps the file and says so, and Retry closes it", async () => {
  const server = makeServer()
  seedSubViews(server, [fileView("README.md")])
  await mount(server)
  await expect.element(fileTab("README.md")).toBeVisible()
  server.failNextCall("tab.closeSubView")

  await page.getByRole("button", { name: "Close README.md", includeHidden: true }).click()
  await expect.element(card().getByText("README.md could not be closed. Retry.")).toBeVisible()
  await expect.element(fileTab("README.md")).toBeVisible()
  await card().getByRole("button", { name: "Retry" }).click()
  await expect.element(card()).not.toBeInTheDocument()
})

test("a file keeps its scroll position when another file or session comes and goes", async () => {
  const server = makeServer()
  const long = Array.from({ length: 2000 }, (_, n) => `line ${n}`).join("\n")
  server.files.set(`${project}/src/main.ts`, { kind: "text", text: long })
  seedSubViews(server, ["README.md", "src/main.ts"].map(fileView))
  await mount(server)
  await expect.element(code("main.ts").getByText("line 0", { exact: true })).toBeVisible()

  const scroller = () => document.querySelector<HTMLElement>(".iv-sub-view-card .cm-scroller")!
  // Until CodeMirror measures a line, the height of the 2000 lines is only an estimate.
  const measuredHeight = () =>
    2000 * scroller().querySelector<HTMLElement>(".cm-line")!.getBoundingClientRect().height
  await expect.poll(() => scroller().scrollHeight).toBeGreaterThanOrEqual(measuredHeight())
  scroller().scrollTop = 6000
  scroller().dispatchEvent(new Event("scroll"))
  await fileTab("README.md").click()
  await expect.element(code("README.md")).toBeVisible()
  await sessionTab("Fix the cart").getByRole("tab").click()
  await sessionTab("Checkout flow").getByRole("tab").click()
  await fileTab("main.ts").click()
  await expect.element(code("main.ts")).toBeVisible()
  await expect.poll(() => scroller().scrollTop).toBe(6000)
})
