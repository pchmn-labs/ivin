import { DateTime } from "effect"
import { beforeEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { makeFakeServer } from "../core/fake-server-client.ts"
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
  server.folders.set(project, folder("src/", "docs/", "README.md"))
  server.folders.set(`${project}/src`, folder("main.ts"))
  server.folders.set(`${project}/docs`, folder("guide.md"))
  server.files.set(`${project}/README.md`, { kind: "text", text: "# Shop\n" })
  server.openTab("s1")
  return server
}

const item = (name: string) => page.getByRole("treeitem", { name, exact: true })
const menuItem = (name: string) => page.getByRole("menuitem", { name, exact: true })
const field = (name: string) => page.getByRole("textbox", { name, exact: true })

const mountTree = async () => {
  const server = makeServer()
  await mountApp(server, { height: 800 })
  await showFilesByKeybinding()
  await expect.element(item("src")).toBeVisible()
  return server
}

beforeEach(async () => {
  localStorage.clear()
  await page.viewport(1400, 800)
})

test("F2 renames the selected row in place, its name selected without its extension", async () => {
  const server = await mountTree()
  await item("README.md").click()
  await userEvent.keyboard("{F2}")
  const name = field("New name")
  await expect.element(name).toHaveFocus()
  const input = name.element() as HTMLInputElement
  expect(input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0)).toBe("README")
  await userEvent.keyboard("NOTES{Enter}")
  await expect.element(item("NOTES.md")).toBeVisible()
  expect(server.entryCalls).toEqual([{ rpc: "file.moveEntry", paths: ["README.md", "NOTES.md"] }])
})

test("New File in a folder's menu refuses a name it holds, under the tree, then creates the file", async () => {
  const server = await mountTree()
  await item("src").click()
  await expect.element(item("main.ts")).toBeVisible()
  await item("main.ts").click({ button: "right" })
  await menuItem("New File…").click()
  await userEvent.keyboard("main.ts")
  await expect.element(page.getByText("“main.ts” already exists in “src”.")).toBeVisible()
  await userEvent.keyboard("{Enter}")
  expect(server.entryCalls).toEqual([])

  await userEvent.clear(field("File name"))
  await userEvent.keyboard("cart.ts{Enter}")
  await expect.element(item("cart.ts")).toBeVisible()
  expect(server.entryCalls).toEqual([{ rpc: "file.createFile", paths: ["src/cart.ts"] }])
})

test("Escape gives up a new folder and leaves no row behind", async () => {
  const server = await mountTree()
  await item("docs").click({ button: "right" })
  await menuItem("New Folder…").click()
  await expect.element(field("Folder name")).toHaveFocus()
  await userEvent.keyboard("{Escape}")
  await expect.element(field("Folder name")).not.toBeInTheDocument()
  expect(server.entryCalls).toEqual([])
})

test("Copy then Paste copies a file into a folder, and a second Paste beside it takes a copy name", async () => {
  const server = await mountTree()
  await item("README.md").click()
  await userEvent.keyboard(`{${mod}>}c{/${mod}}`)
  await item("docs").click({ button: "right" })
  await menuItem("Paste").click()
  await expect.element(item("guide.md")).toBeVisible()
  // The pasted copy takes its row under docs, which moves the root's README.md down.
  await expect.element(item("README.md").nth(1)).toBeVisible()
  // The root's copy is the last row, after the opened docs folder's.
  await item("README.md").last().click({ button: "right" })
  await menuItem("Paste").click()
  await expect.element(item("README copy.md")).toBeVisible()
  expect(server.entryCalls).toEqual([
    { rpc: "file.copyEntry", paths: ["README.md", "docs/README.md"] },
    { rpc: "file.copyEntry", paths: ["README.md", "README copy.md"] },
  ])
})

test("a rename that fails says why under the tree, and Retry runs it again", async () => {
  const server = await mountTree()
  server.entryFailure = "unwritable"
  await item("docs").click({ button: "right" })
  await menuItem("Rename…").click()
  await userEvent.keyboard("{Control>}a{/Control}{Meta>}a{/Meta}guides{Enter}")
  await expect
    .element(page.getByText("Couldn't rename “docs”: ivin has no permission to write there."))
    .toBeVisible()
  server.entryFailure = null
  await page.getByRole("button", { name: "Retry" }).click()
  await expect.element(item("guides")).toBeVisible()
})
