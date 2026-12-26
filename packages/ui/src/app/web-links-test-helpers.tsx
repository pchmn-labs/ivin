import { defaultSettings } from "@ivin/contracts/setting"
import { expect, vi } from "vitest"
import { page } from "vitest/browser"
import type { DesktopWebPageState } from "../core/desktop-bridge.ts"
import { selectBuiltinPlugins } from "../core/test-builtin-plugins.ts"
import { makeShopServer, mountApp } from "./test-app.tsx"

export const webLinkPlugins = selectBuiltinPlugins(
  "approvals",
  "browser",
  "changes",
  "composer",
  "files",
  "messages",
  "questions",
  "sessions",
  "tool-calls",
  "working",
)

export const prUrl = "https://github.com/acme/shop/pull/7"
export const CAPTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

export const fakeDesktop = () => {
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
        agent: null,
        agentTurn: null,
        ...state,
      }),
    unroutedLink: (url: string, otherPlace = false) => linkListener?.({ url, otherPlace }),
  }
}

export const answer = (text: string) => ({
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

export const storagePerProject = (value: boolean) => ({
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

export const openLinksIn = (value: "ivin" | "Default browser", perProject = false) => ({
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

export const setup = async (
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
  const screen = await mountApp(server, { height: 800, plugins: webLinkPlugins })
  return { server, desktop, screen }
}

export const mod = navigator.platform.includes("Mac") ? "Meta" : "Control"
export const link = () => page.getByRole("link", { name: "the pull request", exact: true })
export const otherPlaceClick = { modifiers: ["ControlOrMeta" as const] }
// The capture has no role: the open menu hides the rest of the window from the accessibility tree.
export const capture = () => document.querySelector(".iv-web-page__capture")
export const bar = () => page.getByTestId("web-page")
export const pageViews = (server: ReturnType<typeof makeShopServer>) =>
  server.subViews.get("s1")?.subViews.filter((view) => view.view === "browser/page") ?? []
export const keyOf = (params: Readonly<Record<string, unknown>>) =>
  `browser:s1\n${String(params["url"])}\n${String(params["pageId"])}`
export const openLink = async (server: ReturnType<typeof makeShopServer>) => {
  await link().click()
  await expect.poll(() => pageViews(server)).toHaveLength(1)
  return keyOf(pageViews(server)[0]!.params)
}
