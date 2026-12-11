import { RegistryContext, RegistryProvider } from "@effect/atom-react"
import { DateTime } from "effect"
import type { AtomRegistry } from "effect/reactivity"
import { useContext, useEffect } from "react"
import { afterEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { AppState } from "../core/test-app-state.tsx"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import { keybindingsOf } from "../modules/keybinding/atoms/keybindings.ts"
import { normalizeKey } from "../modules/keybinding/rules/key.ts"
import { findCommand } from "../modules/keybinding/rules/resolve-keybindings.ts"
import {
  settingsPageOpenAtom,
  settingsSectionAtom,
} from "../modules/setting/atoms/settings-page.ts"
import { App } from "./app.tsx"

const mac = navigator.platform.includes("Mac")
const mod = mac ? "Meta" : "Control"
const label = (macLabel: string, other: string) => (mac ? macLabel : other)

let registryOfApp: AtomRegistry.AtomRegistry
function CaptureRegistry() {
  const registry = useContext(RegistryContext)
  useEffect(() => {
    registryOfApp = registry
  }, [registry])
  return null
}

const openKeybindingsFile = vi.fn<() => Promise<string | null>>()
afterEach(() => openKeybindingsFile.mockReset())
Object.defineProperty(window, "ivin", {
  configurable: true,
  value: {
    pickFolder: () => Promise.resolve(null),
    openSettingsFile: () => Promise.resolve(null),
    openKeybindingsFile,
  },
})

const openSection = async () => {
  const server = makeFakeServer({
    project: { path: "/dev/ivin", name: "ivin", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  await page.viewport(1280, 800)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <CaptureRegistry />
      <AppState />
      <App plugins={builtinPlugins} />
    </RegistryProvider>,
  )
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")
  registryOfApp.set(settingsSectionAtom, "keybindings")
  registryOfApp.set(settingsPageOpenAtom, true)
  await expect.element(page.getByRole("heading", { name: "Keybindings" })).toBeVisible()
  await expect.element(rowOf("Toggle sidebar")).toBeVisible()
  return server
}

const rowOf = (title: string) =>
  page.getByRole("listitem").filter({ has: page.getByText(title, { exact: true }) })
const changeButton = (title: string, key: string) =>
  rowOf(title).getByRole("button", { name: `Change ${key}` })
const addButton = (title: string) => rowOf(title).getByRole("button", { name: "Add a key" })
const toggleSidebar = label("⌘\\", "Ctrl+\\")
const modJ = label("⌘J", "Ctrl+J")
const modT = label("⌘T", "Ctrl+T")

test("every command is listed with its keys and where they work, hidden ones and plugins' included", async () => {
  await openSection()
  const treeRow = rowOf("Move down in the tree")
  await expect.element(treeRow.getByText("tree.focusNext")).toBeVisible()
  await expect.element(treeRow.getByText("In the file tree")).toBeVisible()
  await expect.element(treeRow.getByRole("button", { name: "Change ↓" })).toBeVisible()
  await expect.element(rowOf("Toggle sidebar").getByText("where")).not.toBeInTheDocument()
  await expect.element(page.getByRole("heading", { name: "Tabs" })).toBeVisible()
})

test("a changed key shows while held, is taken on release, and works at once without running while recorded", async () => {
  await openSection()
  await changeButton("Toggle sidebar", toggleSidebar).click()
  await expect.element(rowOf("Toggle sidebar").getByRole("status")).toHaveTextContent("Press a key")

  await userEvent.keyboard(`{${mod}>}`)
  await expect
    .element(rowOf("Toggle sidebar").getByRole("status"))
    .toHaveTextContent(label("⌘", "Ctrl+"))
  await userEvent.keyboard("j")
  await expect.element(rowOf("Toggle sidebar").getByRole("status")).toHaveTextContent(modJ)
  await userEvent.keyboard(`{/${mod}}`)

  await expect.element(changeButton("Toggle sidebar", modJ)).toBeVisible()
  await expect.element(changeButton("Toggle sidebar", toggleSidebar)).not.toBeInTheDocument()
  await expect.element(rowOf("Toggle sidebar").getByRole("img", { name: "Changed" })).toBeVisible()
  await expect.element(addButton("Toggle sidebar")).toHaveFocus()
  const resolved = () => registryOfApp.get(keybindingsOf(mac))
  await vi.waitFor(() =>
    expect(findCommand(resolved(), normalizeKey("mod+j", { mac })!, [])).toBe("sidebar.toggle"),
  )
  expect(findCommand(resolved(), normalizeKey("mod+\\", { mac })!, [])).toBeNull()
})

test("Escape cancels a recording without closing the settings", async () => {
  await openSection()
  await addButton("Open settings").click()
  await expect.element(rowOf("Open settings").getByRole("status")).toBeVisible()
  await userEvent.keyboard("{Escape}")
  await expect.element(rowOf("Open settings").getByRole("status")).not.toBeInTheDocument()
  await expect.element(page.getByRole("heading", { name: "Keybindings" })).toBeVisible()
})

test("a plain letter is refused with a reason, except for a command of the file tree", async () => {
  await openSection()
  await addButton("New tab").click()
  await userEvent.keyboard("a")
  await expect
    .element(rowOf("New tab").getByRole("alert"))
    .toHaveTextContent(
      label(
        "A alone would stop you typing it. Hold ⌘, ⌃ or ⌥ with it.",
        "A alone would stop you typing it. Hold Ctrl or Alt with it.",
      ) + "Dismiss",
    )
  await rowOf("New tab").getByRole("button", { name: "Dismiss" }).click()
  await expect.element(rowOf("New tab").getByRole("alert")).not.toBeInTheDocument()

  await addButton("Move down in the tree").click()
  await userEvent.keyboard("j")
  await expect
    .element(rowOf("Move down in the tree").getByRole("button", { name: "Change J" }))
    .toBeVisible()
})

test("a key taken in the same area names the other command, and Replace moves it", async () => {
  await openSection()
  await addButton("Toggle sidebar").click()
  await userEvent.keyboard(`{${mod}>}t{/${mod}}`)
  const notice = rowOf("Toggle sidebar").getByRole("alert")
  await expect.element(notice).toHaveTextContent(`${modT} already runs New tab here.CancelReplace`)
  await expect.element(changeButton("Toggle sidebar", modT)).not.toBeInTheDocument()

  await notice.getByRole("button", { name: "Replace" }).click()
  await expect.element(changeButton("Toggle sidebar", modT)).toBeVisible()
  await expect.element(changeButton("New tab", modT)).not.toBeInTheDocument()
})

test("a removed key comes back with Reset, which shows only on a changed row", async () => {
  await openSection()
  await expect
    .element(rowOf("Toggle sidebar").getByRole("button", { name: "Reset to default" }))
    .not.toBeInTheDocument()
  await rowOf("Toggle sidebar")
    .getByRole("button", { name: `Remove ${toggleSidebar}` })
    .click()
  await expect.element(changeButton("Toggle sidebar", toggleSidebar)).not.toBeInTheDocument()

  await rowOf("Toggle sidebar").getByRole("button", { name: "Reset to default" }).click()
  await expect.element(changeButton("Toggle sidebar", toggleSidebar)).toBeVisible()
  await expect
    .element(rowOf("Toggle sidebar").getByRole("img", { name: "Changed" }))
    .not.toBeInTheDocument()
})

test("a sequence written by hand says it is not handled yet and can be removed", async () => {
  const server = await openSection()
  server.setUserKeybindings({
    keybindings: [{ key: "mod+k mod+s", command: "settings.open", when: null }],
    problem: null,
  })
  const row = rowOf("Open settings")
  await expect.element(row.getByText("Two-key sequences are not handled yet.")).toBeVisible()
  await row.getByRole("button", { name: `Remove ${label("⌘K ⌘S", "Ctrl+K Ctrl+S")}` }).click()
  await expect
    .element(row.getByText("Two-key sequences are not handled yet."))
    .not.toBeInTheDocument()
})

test("the search narrows the list, and says when nothing matches", async () => {
  await openSection()
  const search = page.getByRole("textbox", { name: "Search keybindings" })
  await search.fill("sidebar")
  await expect.element(rowOf("Toggle sidebar")).toBeVisible()
  await expect.element(rowOf("New tab")).not.toBeInTheDocument()
  await search.fill("zzz")
  await expect.element(page.getByText("No command or key matches “zzz”.")).toBeVisible()
})

test("a file the app cannot read shows its problem, and nothing can be changed until it is fixed", async () => {
  const server = await openSection()
  server.setUserKeybindings({ keybindings: [], problem: { reason: "notJson", entry: null } })
  const problem = page.getByRole("alert").filter({ hasText: "is not valid JSON" })
  await expect.element(problem).toBeVisible()
  await expect.element(changeButton("Toggle sidebar", toggleSidebar)).not.toBeInTheDocument()
  await expect.element(addButton("Toggle sidebar")).not.toBeInTheDocument()

  openKeybindingsFile.mockResolvedValue(null)
  await problem.getByRole("button", { name: "Open keybindings.json" }).click()
  expect(openKeybindingsFile).toHaveBeenCalledOnce()

  server.setUserKeybindings({ keybindings: [], problem: null })
  await expect.element(changeButton("Toggle sidebar", toggleSidebar)).toBeVisible()
})

test("a failed write shows next to the row, and Retry saves it", async () => {
  const server = await openSection()
  server.failNextCall("keybinding.edit")
  await rowOf("Toggle sidebar")
    .getByRole("button", { name: `Remove ${toggleSidebar}` })
    .click()
  const failure = rowOf("Toggle sidebar").getByRole("alert")
  await expect.element(failure).toHaveTextContent("The keybinding was not saved.Retry")

  await failure.getByRole("button", { name: "Retry" }).click()
  await expect.element(rowOf("Toggle sidebar").getByRole("alert")).not.toBeInTheDocument()
  await expect.element(changeButton("Toggle sidebar", toggleSidebar)).not.toBeInTheDocument()
})

test("Open keybindings.json opens the file, and says so when it could not", async () => {
  await openSection()
  openKeybindingsFile.mockResolvedValue("no application")
  await page.getByRole("button", { name: "Open keybindings.json" }).click()
  await expect.element(page.getByText("~/.ivin/keybindings.json did not open.")).toBeVisible()
})
