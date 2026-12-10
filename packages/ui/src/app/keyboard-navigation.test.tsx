import { afterEach, beforeEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { FakeServer } from "../core/fake-server-client.ts"
import { storeSidebarTab } from "./stored-sidebar-tab.ts"
import {
  fileView,
  folder,
  makeShopServer,
  mountApp,
  seedSubViews,
  shopProject,
} from "./test-app.tsx"

const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"
const project = shopProject

const makeServer = () => {
  const server = makeShopServer()
  server.folders.set(project, folder("src/", "README.md"))
  server.folders.set(`${project}/src`, folder("main.ts"))
  server.files.set(`${project}/README.md`, { kind: "text", text: "# Shop\n" })
  server.files.set(`${project}/src/main.ts`, { kind: "text", text: 'export const shop = "open"\n' })
  server.openTab("s2")
  server.openTab("s1")
  return server
}

const seedTwoFiles = (server: FakeServer, state?: { fullWidth?: boolean }) =>
  seedSubViews(server, [fileView("README.md"), fileView("src/main.ts")], state)

const mount = (server: FakeServer) => mountApp(server, { height: 800 })

const barTab = (title: string) =>
  page.getByRole("tablist", { name: "Open tabs" }).getByRole("tab", { name: new RegExp(title) })
const sidebarTab = (name: string) =>
  page.getByRole("tablist", { name: "Sidebar" }).getByRole("tab", { name })
const rowTab = (name: string) =>
  page
    .getByRole("region", { name: "Open files" })
    .getByRole("tablist", { name: "Open files" })
    .getByRole("tab", { name, exact: true })
const composer = () => page.getByRole("textbox", { name: "Message" })
const code = (name: string) => page.getByRole("textbox", { name })
const tree = () => page.getByRole("tree", { name: "Files" })
const withMod = (keys: string) => `{${mod}>}${keys}{/${mod}}`
const withModShift = (key: string) => `{${mod}>}{Shift>}${key}{/Shift}{/${mod}}`

beforeEach(async () => {
  localStorage.clear()
  await page.viewport(1400, 800)
})
afterEach(() => localStorage.clear())

test("next and previous tab go round the bar, and ⌘9 goes to the last tab", async () => {
  await mount(makeServer())
  // The bar holds Fix the cart, then Checkout flow, which is selected.
  await expect.element(barTab("Checkout flow")).toHaveAttribute("aria-selected", "true")

  await userEvent.keyboard("{Control>}{Tab}{/Control}")
  await expect.element(barTab("Fix the cart")).toHaveAttribute("aria-selected", "true")
  await userEvent.keyboard("{Control>}{Shift>}{Tab}{/Shift}{/Control}")
  await expect.element(barTab("Checkout flow")).toHaveAttribute("aria-selected", "true")
  await userEvent.keyboard(withMod("{Alt>}{ArrowRight}{/Alt}"))
  await expect.element(barTab("Fix the cart")).toHaveAttribute("aria-selected", "true")

  await userEvent.keyboard(withMod("9"))
  await expect.element(barTab("Checkout flow")).toHaveAttribute("aria-selected", "true")
})

test("Focus sidebar keeps the open sidebar tab and shows a hidden sidebar", async () => {
  storeSidebarTab("files/panel")
  await mount(makeServer())
  await expect.element(tree()).toBeVisible()
  await composer().click()

  await userEvent.keyboard(withModShift("1"))
  await expect.element(tree()).toHaveFocus()
  await expect.element(sidebarTab("Files")).toHaveAttribute("aria-selected", "true")

  await page.getByRole("button", { name: "Toggle sidebar" }).click()
  await expect.element(page.getByRole("complementary")).not.toBeInTheDocument()
  await userEvent.keyboard(withModShift("1"))
  await expect.element(tree()).toHaveFocus()
})

test("Focus composer shows the chat over a file in full width and puts the focus in the message field", async () => {
  const server = makeServer()
  seedTwoFiles(server, { fullWidth: true })
  await mount(server)
  await expect.element(code("main.ts")).toBeVisible()

  await userEvent.keyboard(withModShift("2"))
  await expect.element(composer()).toHaveFocus()
  expect(server.subViews.get("s1")?.sessionTabSelected).toBe(true)

  await rowTab("README.md").click()
  await expect.element(code("README.md")).toBeVisible()
  await userEvent.keyboard(withMod("l"))
  await expect.element(composer()).toHaveFocus()
})

test("Focus files card puts the focus in the selected file, and shows it over the chat in full width", async () => {
  const server = makeServer()
  seedTwoFiles(server)
  await mount(server)
  await expect.element(code("main.ts")).toBeVisible()
  await composer().click()

  await userEvent.keyboard(withModShift("3"))
  await expect.element(code("main.ts")).toHaveFocus()

  await userEvent.keyboard(withMod("{Shift>}{Enter}{/Shift}"))
  await rowTab("Session").click()
  await expect.element(composer()).toBeVisible()
  await userEvent.keyboard(withModShift("3"))
  await expect.element(code("main.ts")).toHaveFocus()
})
