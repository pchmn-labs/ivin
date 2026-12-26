import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import {
  bar,
  capture,
  fakeDesktop,
  CAPTURE,
  link,
  openLink,
  pageViews,
  prUrl,
  setup,
  webLinkPlugins,
} from "./web-links-test-helpers.tsx"
import { mountApp } from "./test-app.tsx"

beforeEach(async () => {
  await page.viewport(1400, 800)
})
afterEach(() => vi.unstubAllGlobals())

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
  await mountApp(server, { height: 800, plugins: webLinkPlugins })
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

test("the page shows the agent from its call until the turn ends, and not once it has ended", async () => {
  const { server, desktop } = await setup("ivin")
  const pageKey = await openLink(server)
  await expect.poll(() => desktop.webPages.open.mock.calls.length).toBeGreaterThan(0)
  const setTurn = (turn: number, turnRunning: boolean, status: "working" | "waiting" | "idle") => {
    server.sessions.set("s1", { ...server.sessions.get("s1")!, turn, turnRunning })
    server.setStatus("s1", status)
  }
  const callOf = (turn: number, agent: string | null = null) =>
    desktop.report(pageKey, { agent, agentTurn: { sessionId: "s1", turn } })
  const agent = bar().getByRole("status").getByText("Agent", { exact: true })

  setTurn(1, true, "working")
  callOf(1, "Reading the page")
  await expect.element(bar().getByText("Reading the page")).toBeVisible()
  callOf(1)
  await expect.element(bar().getByText("Reading the page")).not.toBeInTheDocument()
  await expect.element(agent).toBeVisible()

  // The turn ends while its last action still lingers.
  callOf(1, "Taking a screenshot")
  await expect.element(bar().getByText("Taking a screenshot")).toBeVisible()
  setTurn(1, false, "idle")
  await expect.element(bar().getByRole("button", { name: /^Address:/ })).toBeVisible()
  await expect.element(agent).not.toBeInTheDocument()

  // The call of turn 2 shows the window has the new turn when the older call is reported.
  setTurn(2, true, "working")
  callOf(2)
  await expect.element(agent).toBeVisible()
  callOf(1)
  await expect.element(agent).not.toBeInTheDocument()
})
