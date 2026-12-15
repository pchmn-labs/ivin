import { defaultSettings } from "@ivin/contracts/setting"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { DesktopWebPageState } from "../core/desktop-bridge.ts"
import { makeTestSession } from "../core/test-session.ts"
import { makeShopServer, mountApp, shopProject } from "./test-app.tsx"

const prUrl = "https://github.com/acme/shop/pull/7"
const CAPTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

const fakeDesktop = () => {
  let stateListener: ((key: string, state: DesktopWebPageState) => void) | null = null
  let linkListener: ((link: { url: string; otherPlace: boolean }) => void) | null = null
  const webPages = {
    open: vi.fn(),
    setBounds: vi.fn(),
    navigate: vi.fn(),
    act: vi.fn(),
    capture: vi.fn(() => Promise.resolve(CAPTURE)),
    close: vi.fn(),
    onState: (listener: (key: string, state: DesktopWebPageState) => void) => {
      stateListener = listener
      return () => {}
    },
  }
  const openExternal = vi.fn(() => Promise.resolve(null))
  vi.stubGlobal("ivin", {
    platform: "darwin",
    openExternal,
    onWebLink: (listener: (link: { url: string; otherPlace: boolean }) => void) => {
      linkListener = listener
      return () => {}
    },
    webPages,
  })
  return {
    webPages,
    openExternal,
    report: (key: string, state: Partial<DesktopWebPageState>) =>
      stateListener?.(key, {
        url: prUrl,
        title: "",
        canGoBack: false,
        canGoForward: false,
        loading: false,
        failure: null,
        waking: false,
        ...state,
      }),
    unroutedLink: (url: string, otherPlace = false) => linkListener?.({ url, otherPlace }),
  }
}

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

const storagePerProject = (value: boolean) => ({
  pluginId: "browser",
  pluginName: "Browser",
  key: "storagePerProject",
  type: "boolean" as const,
  default: false,
  title: "Separate storage per project",
  description: "Each project's own cookies and site data.",
  value,
  ignored: false,
})

const openLinksIn = (value: "ivin" | "Default browser", perProject = false) => ({
  settings: defaultSettings,
  problem: null,
  pluginSettings: [
    storagePerProject(perProject),
    {
      pluginId: "browser",
      pluginName: "Browser",
      key: "openLinksIn",
      type: "string" as const,
      default: "ivin",
      title: "Open web links in",
      description: "Where a web link opens.",
      values: ["ivin", "Default browser"],
      value,
      ignored: false,
    },
  ],
})

const setup = async (
  setting: "ivin" | "Default browser" = "ivin",
  otherSession = false,
  perProject = false,
) => {
  const desktop = fakeDesktop()
  const server = makeShopServer()
  if (otherSession) server.openTab("s2")
  server.openTab("s1")
  server.seedItems("s1", [answer(`Opened [the pull request](${prUrl}).`)])
  server.setUserSettings(openLinksIn(setting, perProject))
  const screen = await mountApp(server, { height: 800 })
  return { server, desktop, screen }
}

const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"
const link = () => page.getByRole("link", { name: "the pull request", exact: true })
const otherPlaceClick = { modifiers: ["ControlOrMeta" as const] }
// The capture has no role: the open menu hides the rest of the window from the accessibility tree.
const capture = () => document.querySelector(".iv-web-page__capture")
const bar = () => page.getByTestId("web-page")
const pageViews = (server: ReturnType<typeof makeShopServer>) =>
  server.subViews.get("s1")?.subViews.filter((view) => view.view === "browser/page") ?? []
const keyOf = (params: Readonly<Record<string, unknown>>) =>
  `browser:s1\n${String(params["url"])}\n${String(params["pageId"])}`
const openLink = async (server: ReturnType<typeof makeShopServer>) => {
  await link().click()
  await expect.poll(() => pageViews(server)).toHaveLength(1)
  return keyOf(pageViews(server)[0]!.params)
}

beforeEach(async () => {
  await page.viewport(1400, 800)
})
afterEach(() => vi.unstubAllGlobals())

test("with the setting on ivin, a web link in an answer opens the page beside the session's chat", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  await expect
    .poll(() => pageViews(server))
    .toEqual([{ view: "browser/page", params: { url: prUrl, pageId: expect.any(String) } }])
  await expect
    .poll(() => desktop.webPages.open.mock.calls)
    .toContainEqual([pageKey, prUrl, undefined])
  expect(desktop.openExternal).not.toHaveBeenCalled()
})

test("a link selects the view that still shows its address, and opens another once that view went elsewhere", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  await page.getByRole("button", { name: "Open a view" }).click()
  await page.getByRole("menuitem", { name: /^Changes/ }).click()
  const pageTab = page.getByRole("tab", { name: "github.com" })
  await expect.element(pageTab).toHaveAttribute("aria-selected", "false")
  await link().click()
  await expect.element(pageTab).toHaveAttribute("aria-selected", "true")
  expect(pageViews(server)).toHaveLength(1)

  desktop.report(pageKey, { url: "https://github.com/acme/shop/pulls", title: "Pull requests" })
  await expect.element(page.getByRole("tab", { name: "Pull requests" })).toBeVisible()
  await link().click()
  await expect.poll(() => pageViews(server)).toHaveLength(2)
  const second = pageViews(server)[1]!
  expect(second.params["url"]).toBe(prUrl)
  await expect
    .poll(() => desktop.webPages.open.mock.calls)
    .toContainEqual([keyOf(second.params), prUrl, undefined])
})

test("a link clicked for a session off screen selects that session's view still at its address", async () => {
  const { server } = await setup("ivin", true)
  await openLink(server)
  await page.getByRole("tab", { name: /Fix the cart/ }).click()
  await expect.element(page.getByRole("tab", { name: "github.com" })).not.toBeInTheDocument()

  const card = document.createElement("div")
  card.setAttribute("data-link-session", "s1")
  card.innerHTML = `<a href="${prUrl}">the pull request of s1</a>`
  document.body.append(card)
  try {
    await page.getByRole("link", { name: "the pull request of s1" }).click()
    await expect.element(page.getByRole("tab", { name: "github.com" })).toBeVisible()
    expect(pageViews(server)).toHaveLength(1)
  } finally {
    card.remove()
  }
})

test("a session's page stays open while another session is selected for longer than the grace delay", async () => {
  const { server, desktop } = await setup("ivin", true)
  const pageKey = await openLink(server)
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  try {
    await page.getByRole("tab", { name: /Fix the cart/ }).click()
    await expect.element(page.getByRole("tab", { name: "github.com" })).not.toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(10_000)
  } finally {
    vi.useRealTimers()
  }
  expect(desktop.webPages.close).not.toHaveBeenCalled()
  await page.getByRole("tab", { name: /Checkout flow/ }).click()
  await expect.element(page.getByRole("tab", { name: "github.com" })).toBeVisible()
  expect(desktop.webPages.close).not.toHaveBeenCalled()
  expect(desktop.webPages.open.mock.calls.every(([key]) => key === pageKey)).toBe(true)
})

test("a session's page stays open while another project is shown", async () => {
  const desktop = fakeDesktop()
  const server = makeShopServer()
  server.sessions.set(
    "o1",
    makeTestSession({
      id: "o1",
      title: "Other work",
      projectPath: "/dev/other",
      workingFolder: "/dev/other",
    }),
  )
  server.openProject("/dev/other")
  server.openTab("o1")
  server.openProject(shopProject)
  server.openTab("s1")
  server.seedItems("s1", [answer(`Opened [the pull request](${prUrl}).`)])
  server.setUserSettings(openLinksIn("ivin"))
  await mountApp(server, { height: 800 })
  await openLink(server)
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  try {
    await userEvent.keyboard(`{Control>}{${mod}>}]{/${mod}}{/Control}`)
    await expect.element(page.getByRole("tab", { name: /Other work/ })).toBeVisible()
    await vi.advanceTimersByTimeAsync(10_000)
  } finally {
    vi.useRealTimers()
  }
  expect(desktop.webPages.close).not.toHaveBeenCalled()
})

test("with the setting on ivin, ⌘-click opens the link in the default browser", async () => {
  const { server, desktop } = await setup("ivin")
  await link().click(otherPlaceClick)
  await expect.poll(() => desktop.openExternal.mock.calls).toEqual([[prUrl]])
  expect(pageViews(server)).toEqual([])
})

test("with the setting on the default browser, a click opens it there and ⌘-click opens the browser view", async () => {
  const { server, desktop } = await setup("Default browser")
  await link().click()
  await expect.poll(() => desktop.openExternal.mock.calls).toEqual([[prUrl]])
  expect(pageViews(server)).toEqual([])
  await link().click(otherPlaceClick)
  await expect.poll(() => pageViews(server)).toHaveLength(1)
})

test("a link the window did not route itself, such as a plugin's window.open, follows the setting too", async () => {
  const { server, desktop } = await setup("ivin")
  await expect.element(link()).toBeVisible()
  desktop.unroutedLink(prUrl)
  await expect.poll(() => pageViews(server)).toHaveLength(1)
  desktop.unroutedLink("https://example.com", true)
  await expect.poll(() => desktop.openExternal.mock.calls).toEqual([["https://example.com"]])
})

test("the page sits on the view's box, and a menu over it swaps it for a capture until it closes", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  const lastBounds = () => desktop.webPages.setBounds.mock.calls.at(-1)
  await expect.poll(() => lastBounds()?.[1]).toMatchObject({ width: expect.any(Number) })
  expect(lastBounds()?.[0]).toBe(pageKey)

  await page.getByRole("tab", { name: "github.com" }).click({ button: "right" })
  await expect.element(page.getByRole("menuitem", { name: "Close" })).toBeVisible()
  await expect.poll(() => desktop.webPages.capture).toHaveBeenCalledWith(pageKey)
  await expect.poll(() => lastBounds()).toEqual([pageKey, null])
  await expect.poll(() => capture()?.getAttribute("src")).toBe(CAPTURE)

  await userEvent.keyboard("{Escape}")
  await expect.poll(() => lastBounds()?.[1]).not.toBeNull()
  await expect.poll(() => capture()).toBeNull()
})

test("a page waking from sleep shows how it looked, under Waking up, until it has loaded", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  desktop.report(pageKey, { waking: true, loading: true })
  await expect.element(page.getByRole("status").getByText("Waking up")).toBeVisible()
  await expect.poll(() => capture()?.getAttribute("src")).toBe(CAPTURE)
  desktop.report(pageKey, { waking: false, loading: false })
  await expect.element(page.getByText("Waking up")).not.toBeInTheDocument()
  expect(capture()).toBeNull()
})

test("a page that fails to load says why in its place, and Retry reloads it", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  desktop.report(pageKey, { failure: "ERR_INTERNET_DISCONNECTED" })
  await expect
    .element(
      page.getByText(
        "Could not load github.com: this computer is offline. Check your connection, then retry.",
      ),
    )
    .toBeVisible()
  await expect.poll(() => desktop.webPages.setBounds.mock.calls.at(-1)).toEqual([pageKey, null])
  await page.getByRole("button", { name: "Retry" }).click()
  expect(desktop.webPages.act).toHaveBeenCalledWith(pageKey, "reload")
})

test("the page follows its view's box when the window is resized", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  const lastBounds = () => desktop.webPages.setBounds.mock.calls.at(-1)
  await expect.poll(() => lastBounds()?.[1]).not.toBeNull()
  const before = lastBounds()![1] as { width: number }
  await page.viewport(1100, 800)
  await expect
    .poll(() => (lastBounds()![1] as { width: number } | null)?.width)
    .toBeLessThan(before.width)
  expect(lastBounds()![0]).toBe(pageKey)
})

test("the view's tab takes the page's title, and closing the view closes its page", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  desktop.report(pageKey, { title: "Fix the cart by someone · Pull Request #7" })
  const tab = page.getByRole("tab", { name: "Fix the cart by someone · Pull Request #7" })
  await expect.element(tab).toBeVisible()
  await tab.click({ button: "right" })
  await page.getByRole("menuitem", { name: "Close" }).click()
  // A page outlives its view for a moment, in case the view is only moving to another placement.
  await expect.poll(() => desktop.webPages.close.mock.calls, { timeout: 8000 }).toEqual([[pageKey]])
}, 15_000)

test("moving the view to a dialog keeps its page, which the dialog it sits in does not cover", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  await page.getByRole("tab", { name: "github.com" }).click({ button: "right" })
  await page.getByRole("menuitem", { name: "Dialog" }).click()
  await expect.element(page.getByRole("dialog")).toBeVisible()
  await expect.poll(() => pageViews(server)).toEqual([])
  await expect.poll(() => desktop.webPages.setBounds.mock.calls.at(-1)?.[1]).not.toBeNull()
  expect(capture()).toBeNull()
  expect(desktop.webPages.close).not.toHaveBeenCalled()
  expect(desktop.webPages.open.mock.calls.every(([key]) => key === pageKey)).toBe(true)
})

test("after a relaunch, the restored view opens its page at the last address it showed", async () => {
  const { server, desktop, screen } = await setup("ivin")
  const pageKey = await openLink(server)
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  desktop.report(pageKey, { url: `${prUrl}/files`, title: "Files changed" })
  await expect.element(page.getByRole("tab", { name: "Files changed" })).toBeVisible()
  await screen.unmount()

  const relaunched = fakeDesktop()
  await mountApp(server, { height: 800 })
  await expect
    .poll(() => relaunched.webPages.open.mock.calls)
    .toEqual([[pageKey, `${prUrl}/files`, undefined]])
})

test("the bar goes back and forward, reloads, loads a typed address as https, and opens the page in the default browser", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  desktop.report(pageKey, { url: `${prUrl}/files`, canGoBack: true })
  await expect
    .element(page.getByRole("button", { name: `Address: ${prUrl}/files. Edit` }))
    .toBeVisible()

  await bar().getByRole("button", { name: "Back" }).click()
  expect(desktop.webPages.act).toHaveBeenLastCalledWith(pageKey, "back")
  await expect.element(bar().getByRole("button", { name: "Forward" })).toBeDisabled()
  await bar().getByRole("button", { name: "Reload" }).click()
  expect(desktop.webPages.act).toHaveBeenLastCalledWith(pageKey, "reload")

  await page.getByRole("button", { name: /^Address:/ }).click()
  const field = page.getByRole("textbox", { name: "Address" })
  await expect.element(field).toHaveFocus()
  await userEvent.keyboard("example.com/docs{Enter}")
  expect(desktop.webPages.navigate).toHaveBeenCalledWith(pageKey, "https://example.com/docs")
  expect(desktop.webPages.act).toHaveBeenLastCalledWith(pageKey, "focus")

  await bar().getByRole("button", { name: "Open in default browser" }).click()
  await expect.poll(() => desktop.openExternal.mock.calls).toEqual([[`${prUrl}/files`]])
})

test("while the page loads the bar offers Stop, and Escape in the address leaves it as it was", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  desktop.report(pageKey, { loading: true })
  await bar().getByRole("button", { name: "Stop" }).click()
  expect(desktop.webPages.act).toHaveBeenLastCalledWith(pageKey, "stop")
  await page.getByRole("button", { name: /^Address:/ }).click()
  await userEvent.keyboard("elsewhere.com{Escape}")
  await expect.element(page.getByRole("button", { name: `Address: ${prUrl}. Edit` })).toBeVisible()
  expect(desktop.webPages.navigate).not.toHaveBeenCalled()
})

test("an address that cannot be loaded keeps the field open and red, with what was typed", async () => {
  const { desktop } = await setup("ivin")
  await link().click()
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  await page.getByRole("button", { name: /^Address:/ }).click()
  await userEvent.keyboard("not an address{Enter}")
  const field = page.getByRole("textbox", { name: "Address" })
  await expect.element(field).toHaveAttribute("aria-invalid", "true")
  await expect.element(field).toHaveValue("not an address")
  expect(desktop.webPages.navigate).not.toHaveBeenCalled()
})

test("Browser in the sub-view row's + menu opens a blank page, which the first typed address creates", async () => {
  const { server, desktop } = await setup("ivin")
  await link().click()
  await expect.poll(() => pageViews(server)).toHaveLength(1)
  await page.getByRole("button", { name: "Open a view" }).click()
  await page.getByRole("menuitem", { name: "Browser" }).click()

  await expect.poll(() => pageViews(server)).toHaveLength(2)
  const pageId = pageViews(server)[1]?.params["pageId"] as string
  expect(pageViews(server)[1]?.params["url"]).toBe("")
  const field = page.getByRole("textbox", { name: "Address" })
  await expect.element(field).toHaveFocus()

  const blankKey = `browser:s1\n\n${pageId}`
  await userEvent.keyboard("example.com{Enter}")
  await expect
    .poll(() => desktop.webPages.open.mock.calls)
    .toContainEqual([blankKey, "https://example.com/", undefined])
  expect(desktop.webPages.navigate).not.toHaveBeenCalled()
})

test("Changes in the sub-view row's + menu opens the all changes view", async () => {
  const { server } = await setup("ivin")
  await link().click()
  await expect.poll(() => pageViews(server)).toHaveLength(1)
  await page.getByRole("button", { name: "Open a view" }).click()
  await page.getByRole("menuitem", { name: /^Changes/ }).click()
  await expect
    .poll(() => server.subViews.get("s1")?.subViews.map((view) => view.view))
    .toContain("changes/all")
})

test("with the storage per project setting, a page opens in its session's project's own storage", async () => {
  const { server, desktop } = await setup("ivin", false, true)
  const pageKey = await openLink(server)
  await expect
    .poll(() => desktop.webPages.open.mock.calls)
    .toContainEqual([pageKey, prUrl, shopProject])
})
