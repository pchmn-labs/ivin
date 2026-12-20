import { EditorView } from "@codemirror/view"
import { DateTime } from "effect"
import { afterEach, beforeEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { makeFakeServer } from "../core/fake-server-client.ts"
import type { FakeServer } from "../core/fake-server/types.ts"
import { makeTestSession } from "../core/test-session.ts"
import { folder, mountApp, showFilesByKeybinding } from "./test-app.tsx"

const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"
const project = "/dev/shop"

const makeServer = () => {
  const server = makeFakeServer({
    project: { path: project, name: "shop", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  server.sessions.set(
    "s1",
    makeTestSession({
      id: "s1",
      title: "Checkout flow",
      projectPath: project,
      workingFolder: project,
    }),
  )
  server.folders.set(project, folder("src/", "!dist/", "README.md"))
  server.folders.set(`${project}/src`, folder("cart.ts", "total.ts"))
  server.folders.set(`${project}/dist`, folder("!bundle.js"))
  server.files.set(`${project}/README.md`, {
    kind: "text",
    text: "# Shop\nThe cart keeps a Cart.\n",
  })
  server.files.set(`${project}/src/cart.ts`, {
    kind: "text",
    text: "export const cart = []\nexport function addToCart(item) {\n  cart.push(item)\n}\n",
  })
  server.files.set(`${project}/src/total.ts`, { kind: "text", text: "export const total = 0\n" })
  server.files.set(`${project}/dist/bundle.js`, { kind: "text", text: "var cart=[]\n" })
  server.openTab("s1")
  return server
}

const mount = async (server: FakeServer) => {
  await mountApp(server, { height: 800 })
  await showFilesByKeybinding()
  await expect.element(page.getByRole("treeitem", { name: "src", exact: true })).toBeVisible()
  return server
}

const query = () => page.getByRole("textbox", { name: "Search in files" })
const results = () => page.getByRole("region", { name: "Search results" })
const fileBlock = (path: string) => results().getByRole("region", { name: path, exact: true })
const head = (path: string) => fileBlock(path).getByRole("button").first()
const line = (path: string, number: number) =>
  fileBlock(path).getByRole("button", { name: new RegExp(`^Line ${number}:`) })

const openSearch = async () => {
  await page.getByRole("button", { name: "Search in files" }).click()
  await expect.element(query()).toHaveFocus()
}

beforeEach(async () => {
  localStorage.clear()
  await page.viewport(1400, 800)
})
afterEach(() => localStorage.clear())

test("the magnifier opens the search, which lists the matching lines by file with their counts", async () => {
  await mount(makeServer())
  await openSearch()
  await userEvent.keyboard("cart")

  await expect.element(page.getByText("5 results in 2 files")).toBeVisible()
  await expect.element(head("README.md")).toHaveTextContent("README.md2")
  await expect.element(line("README.md", 2)).toHaveTextContent("2The cart keeps a Cart.")
  await expect.element(head("src/cart.ts")).toHaveTextContent("cart.tssrc3")
  await expect.element(line("src/cart.ts", 3)).toBeVisible()
  await expect.element(fileBlock("dist/bundle.js")).not.toBeInTheDocument()
})

test("⌘⇧F opens the search from anywhere, and the back button returns to the tree", async () => {
  await mount(makeServer())
  await page.getByRole("treeitem", { name: "src", exact: true }).click()
  await userEvent.keyboard(`{${mod}>}{Shift>}f{/Shift}{/${mod}}`)
  await expect.element(query()).toHaveFocus()

  await page.getByRole("button", { name: "Back to the files" }).click()
  await expect.element(page.getByRole("treeitem", { name: "cart.ts", exact: true })).toBeVisible()
})

test("the toggles and the advanced options go into the search", async () => {
  const server = await mount(makeServer())
  await openSearch()
  await userEvent.keyboard("Cart")
  await expect.element(page.getByText("5 results in 2 files")).toBeVisible()

  await page.getByRole("button", { name: "Match case" }).click()
  await expect.element(page.getByText("2 results in 2 files")).toBeVisible()
  await page.getByRole("button", { name: "Match whole word" }).click()
  await expect.element(page.getByText("1 result in 1 file")).toBeVisible()

  await page.getByText("Advanced options").click()
  await page.getByRole("textbox", { name: "Files to include" }).fill("src, *.md")
  await page.getByRole("textbox", { name: "Files to exclude" }).fill("dist")
  await page.getByRole("switch", { name: "Search ignored files" }).click()
  await expect
    .poll(() => server.textSearches.at(-1))
    .toEqual({
      text: "Cart",
      matchCase: true,
      wholeWord: true,
      regex: false,
      include: ["src", "*.md"],
      exclude: ["dist"],
      ignored: true,
    })
})

test("a line opens the file at that line, and a file's block folds", async () => {
  await mount(makeServer())
  await openSearch()
  await userEvent.keyboard("addToCart")

  await line("src/cart.ts", 2).click()
  await expect.element(page.getByRole("textbox", { name: "cart.ts" })).toBeVisible()
  await expect.poll(selectedInEditor).toBe("addToCart")

  await head("src/cart.ts").click()
  await expect.element(line("src/cart.ts", 2)).not.toBeInTheDocument()
  await head("src/cart.ts").click()
  await expect.element(line("src/cart.ts", 2)).toBeVisible()
})

const selectedInEditor = () => {
  const content = document.querySelector<HTMLElement>(".cm-content")
  const view = content === null ? null : EditorView.findFromDOM(content)
  if (view === null) return ""
  const { from, to } = view.state.selection.main
  return view.state.sliceDoc(from, to)
}

test("an invalid regular expression says why under the field", async () => {
  await mount(makeServer())
  await openSearch()
  await page.getByRole("button", { name: "Use regular expression" }).click()
  await userEvent.keyboard("cart(")
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Not a valid regular expression: parentheses not balanced.")
})

test("a search with no match says so, and a failed one offers Retry", async () => {
  const server = await mount(makeServer())
  await openSearch()
  await userEvent.keyboard("checkout")
  await expect.element(page.getByText("No results for “checkout”.")).toBeVisible()

  server.failNextCall("file.searchText")
  await query().fill("total")
  await expect.element(page.getByRole("button", { name: "Retry" })).toBeVisible()
  await page.getByRole("button", { name: "Retry" }).click()
  await expect.element(page.getByText("1 result in 1 file")).toBeVisible()
})

test("a change on disk searches again", async () => {
  const server = await mount(makeServer())
  await openSearch()
  await userEvent.keyboard("total")
  await expect.element(page.getByText("1 result in 1 file")).toBeVisible()

  server.files.set(`${project}/src/cart.ts`, { kind: "text", text: "const total = 1\n" })
  server.changeOnDisk(project, ["src/cart.ts"])
  await expect.element(page.getByText("2 results in 2 files")).toBeVisible()
})

test("Filter files still filters the tree by name", async () => {
  await mount(makeServer())
  await page.getByRole("button", { name: "Filter files", exact: true }).click()
  await userEvent.keyboard("tot")
  await expect.element(page.getByRole("treeitem", { name: "total.ts", exact: true })).toBeVisible()
  await expect
    .element(page.getByRole("treeitem", { name: "cart.ts", exact: true }))
    .not.toBeInTheDocument()
})
