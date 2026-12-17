import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { FakeServer } from "../core/fake-server-client.ts"
import { firePointer } from "../core/components/drag-reorder/test-pointer.ts"
import {
  fileView,
  folder,
  makeShopServer,
  mountApp,
  seedSubViews,
  shopProject,
  shopWorktree,
} from "./test-app.tsx"

const project = shopProject
const worktree = shopWorktree

const makeServer = () => {
  const server = makeShopServer()
  server.folders.set(project, folder("src/", "logo.png", "bundle.js", "gone.ts", "README.md"))
  server.folders.set(`${project}/src`, folder("main.ts"))
  server.folders.set(worktree, folder("notes.md"))
  server.files.set(`${project}/README.md`, { kind: "text", text: "# Shop\n" })
  server.files.set(`${project}/src/main.ts`, { kind: "text", text: 'export const shop = "open"\n' })
  server.files.set(`${project}/logo.png`, { kind: "binary" })
  server.files.set(`${project}/bundle.js`, {
    kind: "too_large",
    size: 3 * 1024 * 1024,
    limit: 2 * 1024 * 1024,
  })
  server.openTab("s2")
  server.openTab("s1")
  return server
}

const mount = (server: FakeServer) => mountApp(server, { height: 800 })

const showFiles = async () => {
  await page.getByRole("tablist", { name: "Sidebar" }).getByRole("tab", { name: "Files" }).click()
}
const item = (name: string) => page.getByRole("treeitem", { name, exact: true })
const card = () => page.getByRole("region", { name: "Open files" })
const fileTab = (name: string) =>
  card().getByRole("tablist", { name: "Open files" }).getByRole("tab", { name })
const code = (name: string) => page.getByRole("textbox", { name })
const sessionTab = (title: string) => page.getByTestId("tab").filter({ hasText: title })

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

const answer = (text: string) => ({
  sessionId: "s1",
  id: "a1",
  position: 0,
  at: 0,
  type: "message" as const,
  role: "assistant" as const,
  text,
  images: [],
  steer: false,
})
const transcriptLink = (name: string) => page.getByRole("link", { name, exact: true })
const longMain = Array.from({ length: 2000 }, (_, n) => `line ${n + 1}`).join("\n")

test("a file linked in an agent's answer opens beside the chat, and a web link is left to the browser", async () => {
  const server = makeServer()
  server.seedItems("s1", [
    answer(
      "See [the readme](README.md) and [main](/dev/shop/src/main.ts), or [ivin](https://github.com/pchmn-labs/ivin).",
    ),
  ])
  await mount(server)
  await expect
    .element(transcriptLink("ivin"))
    .toHaveAttribute("href", "https://github.com/pchmn-labs/ivin")
  await transcriptLink("the readme").click()
  await expect.element(code("README.md")).toHaveTextContent("# Shop")
  await transcriptLink("main").click()
  await expect.element(fileTab("main.ts")).toHaveAttribute("aria-selected", "true")
  expect(server.subViews.get("s1")?.subViews).toEqual([
    { view: "files/file", params: { path: "README.md" } },
    { view: "files/file", params: { path: "src/main.ts" } },
  ])
})

test("a linked line opens the file scrolled to it, and another link to the file moves there", async () => {
  const server = makeServer()
  server.files.set(`${project}/src/main.ts`, { kind: "text", text: longMain })
  server.seedItems("s1", [answer("[start](src/main.ts:1500) and [end](src/main.ts#L1900-L1905)")])
  await mount(server)
  await transcriptLink("start").click()
  await expect.element(code("main.ts").getByText("line 1500", { exact: true })).toBeInViewport()
  await transcriptLink("end").click()
  await expect.element(code("main.ts").getByText("line 1900", { exact: true })).toBeInViewport()
})

const outsideBar = () =>
  page.getByText(".zshrc is outside the working folder, so it cannot be edited.")

test("a link outside the working folder opens the file read-only, under a bar that says so", async () => {
  const server = makeServer()
  server.files.set("/Users/me/.zshrc", { kind: "text", text: 'export EDITOR="vim"\n' })
  server.seedItems("s1", [answer("[zshrc](/Users/me/.zshrc)")])
  await mount(server)
  await transcriptLink("zshrc").click()
  await expect.element(code(".zshrc")).toHaveTextContent('export EDITOR="vim"')
  await expect.element(outsideBar()).toBeVisible()
  ;(code(".zshrc").element() as HTMLElement).focus()
  await userEvent.keyboard("xyz")
  await expect.element(code(".zshrc")).toHaveTextContent('export EDITOR="vim"')
  expect(server.subViews.get("s1")?.subViews).toEqual([
    { view: "files/file", params: { path: "/Users/me/.zshrc" } },
  ])
})

test("the bar of a file outside the working folder shows it in the platform's file manager", async () => {
  const showInFolder = vi.fn(() => Promise.resolve())
  vi.stubGlobal("ivin", {
    platform: "darwin",
    showInFolder,
    openFolder: () => Promise.resolve(false),
  })
  try {
    const server = makeServer()
    server.files.set("/Users/me/.zshrc", { kind: "text", text: "alias gs=git\n" })
    server.seedItems("s1", [answer("See `/Users/me/.zshrc:1`.")])
    await mount(server)
    await transcriptLink("/Users/me/.zshrc:1").click()
    await page.getByRole("button", { name: "Show in Finder" }).click()
    expect(showInFolder).toHaveBeenCalledWith("/Users/me/.zshrc")
  } finally {
    vi.unstubAllGlobals()
  }
})

test("inline code naming a folder of the working folder shows it selected in the Files tab", async () => {
  const server = makeServer()
  server.folders.set(`${project}/src`, folder("main.ts", "modules/"))
  server.folders.set(`${project}/src/modules`, folder("file.ts"))
  server.seedItems("s1", [answer("Look in `src/modules`.")])
  await mount(server)
  await transcriptLink("src/modules").click()
  await expect.element(item("modules")).toHaveAttribute("aria-selected", "true")
  await expect.element(item("file.ts")).toBeVisible()
})

test("inline code naming a folder outside the working folder opens it in the file manager, and a file opens in the file view", async () => {
  const openFolder = vi.fn((path: string) => Promise.resolve(path === "/etc"))
  vi.stubGlobal("ivin", { platform: "darwin", openFolder })
  try {
    const server = makeServer()
    server.files.set("/Users/me/.zshrc", { kind: "text", text: "alias gs=git\n" })
    server.seedItems("s1", [answer("See `/etc` and `/Users/me/.zshrc`.")])
    await mount(server)
    await transcriptLink("/etc").click()
    expect(openFolder).toHaveBeenCalledWith("/etc")
    await expect.element(outsideBar()).not.toBeInTheDocument()
    await transcriptLink("/Users/me/.zshrc").click()
    await expect.element(outsideBar()).toBeVisible()
  } finally {
    vi.unstubAllGlobals()
  }
})

test("a path in inline code opens its file scrolled to its line, with the mouse or the keyboard", async () => {
  const server = makeServer()
  server.files.set(`${project}/src/main.ts`, { kind: "text", text: longMain })
  server.seedItems("s1", [answer("Start in `src/main.ts:1500`, then read `README.md`.")])
  await mount(server)
  await transcriptLink("src/main.ts:1500").click()
  await expect.element(code("main.ts").getByText("line 1500", { exact: true })).toBeInViewport()
  ;(transcriptLink("README.md").element() as HTMLElement).focus()
  await userEvent.keyboard("{Enter}")
  await expect.element(code("README.md")).toHaveTextContent("# Shop")
})

test("inline code that is not a path, or code in a block, stays plain code", async () => {
  const server = makeServer()
  server.seedItems("s1", [
    answer("Run `npm install`, call `foo()`, see `https://example.com`.\n\n```\nsrc/main.ts\n```"),
  ])
  await mount(server)
  await expect.element(page.getByText("npm install")).toBeVisible()
  expect(page.getByRole("link").elements()).toEqual([])
})

test("a file the agent creates after its answer becomes a link to it", async () => {
  const server = makeServer()
  server.files.set(`${project}/bin/shop`, { kind: "text", text: "#!/bin/sh\n" })
  server.seedItems("s1", [answer("Run `bin/shop`.")])
  await mount(server)
  await expect.poll(() => server.fileListings()).toBeGreaterThan(0)
  await expect.element(transcriptLink("bin/shop")).not.toBeInTheDocument()
  server.folders.set(project, [...server.folders.get(project)!, ...folder("bin/")])
  server.folders.set(`${project}/bin`, folder("shop"))
  server.changeOnDisk(project, ["bin/shop"])
  await transcriptLink("bin/shop").click()
  await expect.element(code("shop")).toHaveTextContent("#!/bin/sh")
})

test("inline code naming a file git ignores opens it, and a name with no file stays code", async () => {
  const server = makeServer()
  server.folders.set(project, [...server.folders.get(project)!, ...folder("!shots/")])
  server.folders.set(`${project}/shots`, folder("!22.png"))
  server.files.set(`${project}/shots/22.png`, { kind: "text", text: "shot\n" })
  server.seedItems("s1", [answer("See `shots/22.png`, not `origin/main`, and `vercel.app`.")])
  await mount(server)
  await transcriptLink("shots/22.png").click()
  await expect.element(code("22.png")).toHaveTextContent("shot")
  await expect.element(page.getByText("origin/main")).toBeVisible()
  await expect.element(transcriptLink("origin/main")).not.toBeInTheDocument()
  expect(transcriptLink("vercel.app").element().getAttribute("href")).toBe("https://vercel.app")
})

test("the file on a tool row that read it opens beside the chat", async () => {
  const server = makeServer()
  server.seedItems("s1", [
    {
      sessionId: "s1",
      id: "t1",
      position: 0,
      at: 0,
      type: "tool_call" as const,
      toolCallId: "tc1",
      name: "Read",
      kind: "read" as const,
      input: { file_path: "/dev/shop/README.md" },
      status: "done" as const,
      output: "# Shop",
    },
  ])
  await mount(server)
  await page.getByTestId("step-summary").click()
  await transcriptLink("/dev/shop/README.md").click()
  await expect.element(code("README.md")).toHaveTextContent("# Shop")
})

test("a linked file that fails to open says so next to the answer, and Retry opens it", async () => {
  const server = makeServer()
  server.seedItems("s1", [answer("[the readme](README.md)")])
  await mount(server)
  server.failNextCall("tab.openSubView")
  await transcriptLink("the readme").click()
  await expect.element(page.getByText("README.md could not be opened. Retry.")).toBeVisible()
  await page.getByRole("button", { name: "Retry" }).click()
  await expect.element(code("README.md")).toHaveTextContent("# Shop")
  await expect
    .element(page.getByText("README.md could not be opened. Retry."))
    .not.toBeInTheDocument()
})

test("a linked file that does not exist opens with the file view's message", async () => {
  const server = makeServer()
  server.seedItems("s1", [answer("[old](src/old.ts:3)")])
  await mount(server)
  await transcriptLink("old").click()
  await expect
    .element(card().getByText("old.ts no longer exists. Retry once it is back."))
    .toBeVisible()
})

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
const GIF = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
const jpeg = () => {
  const canvas = document.createElement("canvas")
  canvas.width = 3
  canvas.height = 2
  return canvas.toDataURL("image/jpeg").split(",")[1]!
}
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>\n'
const image = (name: string) => card().getByRole("img", { name })
// Served from a URL like the desktop app's, never as a data URL.
const imageContent = (mimeType: string, base64: string, version: string) => {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  return {
    kind: "image" as const,
    mimeType,
    url: URL.createObjectURL(new Blob([bytes], { type: mimeType })),
    size: bytes.byteLength,
    version,
  }
}

test("a png, a jpg, a gif and an svg open as images, each with its size", async () => {
  const server = makeServer()
  server.folders.set(project, folder("logo.png", "photo.jpg", "spin.gif", "mark.svg"))
  server.files.set(`${project}/logo.png`, imageContent("image/png", PNG, "1"))
  server.files.set(`${project}/photo.jpg`, imageContent("image/jpeg", jpeg(), "1"))
  server.files.set(`${project}/spin.gif`, imageContent("image/gif", GIF, "1"))
  server.files.set(`${project}/mark.svg`, { kind: "text", text: SVG })
  seedSubViews(server, ["logo.png", "photo.jpg", "spin.gif", "mark.svg"].map(fileView), {
    selected: fileView("logo.png"),
  })
  await mount(server)
  await expect.element(image("logo.png")).toBeVisible()
  expect(image("logo.png").element().getAttribute("src")).toMatch(/^blob:/)
  await expect.element(card().getByText(/^1 × 1 · \d+ B$/)).toBeVisible()
  await fileTab("photo.jpg").click()
  await expect.element(card().getByText(/^3 × 2 · /)).toBeVisible()
  await fileTab("spin.gif").click()
  await expect.element(image("spin.gif")).toBeVisible()
  await fileTab("mark.svg").click()
  await expect.element(card().getByText(/^4 × 4 · /)).toBeVisible()
})

test("an svg switches to its source, editable, and back to the image", async () => {
  const server = makeServer()
  server.folders.set(project, folder("mark.svg"))
  server.files.set(`${project}/mark.svg`, { kind: "text", text: SVG })
  seedSubViews(server, [fileView("mark.svg")])
  await mount(server)
  await expect.element(image("mark.svg")).toBeVisible()
  await card().getByRole("button", { name: "Source" }).click()
  await expect.poll(() => code("mark.svg").element().textContent).toContain("rect width")
  ;(code("mark.svg").element() as HTMLElement).focus()
  await userEvent.keyboard("<!-- -->")
  await expect.poll(() => code("mark.svg").element().textContent).toContain("<!-- --><svg")
  await card().getByRole("button", { name: "Image" }).click()
  await expect.element(image("mark.svg")).toBeVisible()
})

test("an image over the limit, and one that does not decode, say so in place of the image", async () => {
  const server = makeServer()
  server.folders.set(project, folder("demo.gif", "broken.png"))
  server.files.set(`${project}/demo.gif`, {
    kind: "too_large",
    size: 48 * 1024 * 1024,
    limit: 10 * 1024 * 1024,
  })
  server.files.set(`${project}/broken.png`, imageContent("image/png", btoa("not a png"), "1"))
  seedSubViews(server, ["demo.gif", "broken.png"].map(fileView), { selected: fileView("demo.gif") })
  await mount(server)
  await expect
    .element(card().getByText("demo.gif is 48 MB, over the 10 MB ivin shows, so it is not shown."))
    .toBeVisible()
  await fileTab("broken.png").click()
  await expect
    .element(
      card().getByText(
        "broken.png cannot be shown: its data is damaged or in a format ivin cannot read.",
      ),
    )
    .toBeVisible()
  await expect.element(card().getByRole("img")).not.toBeInTheDocument()
})

test("an image changed on disk shows again", async () => {
  const server = makeServer()
  server.folders.set(project, folder("logo.png"))
  server.files.set(`${project}/logo.png`, imageContent("image/png", PNG, "1"))
  seedSubViews(server, [fileView("logo.png")])
  await mount(server)
  await expect.element(card().getByText(/^1 × 1 · /)).toBeVisible()
  server.files.set(`${project}/logo.png`, imageContent("image/jpeg", jpeg(), "2"))
  server.changeOnDisk(project, ["logo.png"])
  await expect.element(card().getByText(/^3 × 2 · /)).toBeVisible()
})

const resizeHandle = () => page.getByRole("separator", { name: "Resize the files card" })
const cardWidth = () => card().element().getBoundingClientRect().width

test("the files card's left edge resizes it, keeps the chat's minimum width, and the size is kept", async () => {
  const server = makeServer()
  seedSubViews(server, [fileView("README.md")])
  const first = await mount(server)
  await expect.element(resizeHandle()).toBeInTheDocument()
  const start = cardWidth()

  ;(resizeHandle().element() as HTMLElement).focus()
  await userEvent.keyboard("{ArrowLeft}{ArrowLeft}")
  await expect.poll(cardWidth).toBe(Math.round(start) + 32)

  const handle = resizeHandle().element()
  for (let i = 0; i < 60; i++)
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }))
  const chat = page.getByRole("main").element().querySelector(".iv-tab-view__session")!
  expect(chat.getBoundingClientRect().width).toBeGreaterThanOrEqual(320)
  const widest = cardWidth()
  await first.unmount()

  await mount(server)
  await expect.poll(cardWidth).toBe(widest)
})

test("the files card in full width has no resize handle", async () => {
  const server = makeServer()
  seedSubViews(server, [fileView("README.md")], { fullWidth: true })
  await mount(server)
  await expect.element(card().getByRole("button", { name: "Beside chat" })).toBeVisible()
  await expect.element(resizeHandle()).not.toBeInTheDocument()
})

test("a selected file's tab scrolls into view in a row of tabs too long for the area", async () => {
  const server = makeServer()
  const paths = Array.from({ length: 30 }, (_, n) => `src/component-number-${n}.ts`)
  seedSubViews(server, paths.map(fileView))
  await mount(server)

  const list = card().getByRole("tablist", { name: "Open files" })
  const selected = list.getByRole("tab", { selected: true })
  await expect.element(selected).toBeVisible()
  const scroller = () => selected.element().closest(".iv-sub-view-card__scroll")!
  expect(scroller().scrollWidth).toBeGreaterThan(scroller().clientWidth)
  await expect
    .poll(() => {
      const box = selected.element().getBoundingClientRect()
      const row = scroller().getBoundingClientRect()
      return box.left >= row.left - 1 && box.right <= row.right + 1
    })
    .toBe(true)

  await fileTab("component-number-0.ts").click()
  await expect
    .poll(() => {
      const box = selected.element().getBoundingClientRect()
      const row = scroller().getBoundingClientRect()
      return box.left >= row.left - 1 && box.right <= row.right + 1
    })
    .toBe(true)
})

test("a right click on an image file copies it to the clipboard as a PNG", async () => {
  const write = vi.spyOn(navigator.clipboard, "write").mockResolvedValue()
  const server = makeServer()
  server.folders.set(project, folder("photo.jpg"))
  server.files.set(`${project}/photo.jpg`, imageContent("image/jpeg", jpeg(), "1"))
  seedSubViews(server, [fileView("photo.jpg")])
  await mount(server)
  await image("photo.jpg").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Copy image" }).click()

  await expect.poll(() => write.mock.calls.length).toBe(1)
  const [item] = write.mock.calls[0]![0]
  expect((await item!.getType("image/png")).type).toBe("image/png")
  write.mockRestore()
})
