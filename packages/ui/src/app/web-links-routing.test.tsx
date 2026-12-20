import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { makeTestSession } from "../core/test-session.ts"
import { makeShopServer, mountApp, shopProject } from "./test-app.tsx"
import {
  answer,
  fakeDesktop,
  link,
  mod,
  openLink,
  openLinksIn,
  otherPlaceClick,
  pageViews,
  prUrl,
  keyOf,
  setup,
  webLinkPlugins,
} from "./web-links-test-helpers.tsx"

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
  await mountApp(server, { height: 800, plugins: webLinkPlugins })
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

test("with the storage per project setting, a page opens in its session's project's own storage", async () => {
  const { server, desktop } = await setup("ivin", false, true)
  const pageKey = await openLink(server)
  await expect
    .poll(() => desktop.webPages.open.mock.calls)
    .toContainEqual([pageKey, prUrl, shopProject])
})
