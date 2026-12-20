import { RegistryProvider } from "@effect/atom-react"
import { Slot, defineUi, useContributions, useSidebarPanel, useTabs } from "@ivin/plugin-api/ui"
import { useEffect, useRef, type ReactNode } from "react"
import { afterEach, beforeEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import type { FakeServer } from "../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { AppState } from "../core/test-app-state.tsx"
import { builtinPlugins } from "../core/test-builtin-plugins.ts"
import type { UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { App } from "./app.tsx"
import { defaultSettings } from "@ivin/contracts/setting"
import { folder, makeShopServer, mod, shopProject } from "./test-app.tsx"

beforeEach(async () => {
  localStorage.clear()
  await page.viewport(1400, 800)
})
afterEach(() => localStorage.clear())

const mount = (extra: UiPluginEntry, setUp: (server: FakeServer) => void = () => {}) => {
  const server = makeShopServer()
  server.folders.set(shopProject, folder("src/", "README.md"))
  server.openTab("s1")
  setUp(server)
  return render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <AppState />
      <App plugins={[...builtinPlugins, extra]} />
    </RegistryProvider>,
  )
}

// A sidebar of plain buttons, one per panel, built on `useSidebarPanel`.
function ButtonSidebar() {
  const panels = useContributions("sidebar.panel")
  const { shown, show, focusRequested, takeFocusRequest } = useSidebarPanel()
  const content = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!focusRequested) return
    takeFocusRequest()
    content.current?.focus()
  }, [focusRequested, takeFocusRequest])
  return (
    <nav aria-label="My sidebar">
      {panels.map((panel) => (
        <button
          key={panel.id}
          type="button"
          aria-pressed={panel.id === shown}
          onClick={() => show(panel.id)}
        >
          {panel.title}
        </button>
      ))}
      <div ref={content} tabIndex={-1} aria-label="My panel" role="region">
        {shown !== null && <Slot slot="sidebar.panel" props={{}} only={shown} />}
      </div>
    </nav>
  )
}

const sidebarPlugin = (component: () => ReactNode): UiPluginEntry => ({
  manifest: { id: "my-sidebar" },
  activate: defineUi((ctx) =>
    ctx.slots.add("sidebar.body", component, { replaces: "default-sidebar/sidebar.body" }),
  ),
})

const throwing = () => {
  throw new Error("no sidebar")
}

test("a plugin replaces the sidebar's content, inside the card's resize handle and hide button", async () => {
  await mount(sidebarPlugin(ButtonSidebar))
  await expect.element(page.getByRole("navigation", { name: "My sidebar" })).toBeVisible()
  expect(page.getByRole("tablist", { name: "Sidebar" }).query()).toBeNull()
  await expect
    .element(page.getByRole("separator", { name: "Resize the sidebar" }))
    .toBeInTheDocument()

  await page.getByRole("button", { name: "Toggle sidebar" }).first().click()
  await expect.element(page.getByRole("navigation", { name: "My sidebar" })).not.toBeInTheDocument()
  await page.getByRole("button", { name: "Toggle sidebar" }).first().click()
  await expect.element(page.getByRole("navigation", { name: "My sidebar" })).toBeVisible()
})

test("the sidebar's keys show and focus the panels of a replacement built on useSidebarPanel", async () => {
  await mount(sidebarPlugin(ButtonSidebar))
  await expect
    .element(page.getByRole("button", { name: "Sessions" }))
    .toHaveAttribute("aria-pressed", "true")

  await userEvent.keyboard("{Control>}2{/Control}")
  await expect
    .element(page.getByRole("button", { name: "Files" }))
    .toHaveAttribute("aria-pressed", "true")
  await expect.element(page.getByRole("tree", { name: "Files" })).toBeVisible()

  await userEvent.keyboard("{Control>}1{/Control}")
  await expect
    .element(page.getByRole("button", { name: "Sessions" }))
    .toHaveAttribute("aria-pressed", "true")

  await page.getByRole("textbox", { name: "Message" }).click()
  await userEvent.keyboard(`{${mod}>}{Shift>}1{/Shift}{/${mod}}`)
  await expect.element(page.getByRole("region", { name: "My panel" })).toHaveFocus()

  await userEvent.keyboard(`{${mod}>}k{/${mod}}`)
  await expect.element(page.getByRole("dialog")).toBeVisible()
})

test("when the replacement fails, the built-in sidebar shows in its place", async () => {
  await mount(sidebarPlugin(throwing))
  await expect.element(page.getByRole("tablist", { name: "Sidebar" })).toBeVisible()
  await expect
    .element(page.getByRole("tablist", { name: "Sidebar" }).getByRole("tab", { name: "Sessions" }))
    .toHaveAttribute("aria-selected", "true")
})

const tabBarPlugin = (component: () => ReactNode): UiPluginEntry => ({
  manifest: { id: "my-tab-bar" },
  activate: defineUi((ctx) =>
    ctx.slots.add("tabBar.body", component, { replaces: "default-tab-bar/tabBar.body" }),
  ),
})

function CountingTabBar() {
  return <p>{useTabs().length} tabs open</p>
}

test("a plugin replaces the tab bar's content, and the tab commands keep working", async () => {
  await mount(tabBarPlugin(CountingTabBar))
  await expect.element(page.getByText("1 tabs open")).toBeVisible()
  expect(page.getByRole("tablist", { name: "Open tabs" }).query()).toBeNull()
  await expect.element(page.getByRole("button", { name: "Toggle sidebar" }).first()).toBeVisible()
  // ⌘W closes a session's tab once the session has loaded.
  await expect
    .element(page.getByRole("heading", { level: 2, name: "shopCheckout flow" }))
    .toBeVisible()

  await userEvent.keyboard(`{${mod}>}w{/${mod}}`)
  await expect.element(page.getByText("0 tabs open")).toBeVisible()
})

test("when the tab bar's replacement fails, the built-in tab bar shows in its place", async () => {
  await mount(
    tabBarPlugin(() => {
      throw new Error("no tabs")
    }),
  )
  await expect
    .element(
      page.getByRole("tablist", { name: "Open tabs" }).getByRole("tab", { name: /Checkout flow/ }),
    )
    .toBeVisible()
})

// Where mod is Ctrl, mod+[ is ctrl+mod+[, which switches projects.
test.skipIf(!navigator.platform.includes("Mac"))(
  "in Floating cards, Back and Forward keys work with a tab bar that draws no buttons",
  async () => {
    await mount(tabBarPlugin(CountingTabBar), (server) => {
      server.openTab("s2")
      server.setUserSettings({
        settings: { ...defaultSettings, window: { ...defaultSettings.window, layout: "panels" } },
        problem: null,
      })
    })
    const row = (title: string) =>
      page.getByTestId("session-item").filter({ hasText: title }).getByRole("button").first()
    const shown = (title: string) =>
      expect.element(page.getByRole("heading", { level: 2, name: title })).toBeVisible()
    await row("Checkout flow").click()
    await shown("shopCheckout flow")
    await row("Fix the cart").click()
    await shown("shopFix the cart")
    expect(page.getByRole("button", { name: "Back" }).query()).toBeNull()

    await userEvent.keyboard(`{${mod}>}[[{/${mod}}`)
    await shown("shopCheckout flow")
  },
)
