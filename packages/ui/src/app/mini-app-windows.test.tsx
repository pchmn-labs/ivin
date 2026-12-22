import { expect, test } from "vitest"
import { page } from "vitest/browser"
import type { DesktopMiniAppWindow, DesktopMiniAppWindowContent } from "../core/desktop-bridge.ts"
import { makeShopServer, mountApp, shopProject } from "./test-app.tsx"

// Stands for the desktop app: it opens what it is asked, and reports the windows open.
const desktop = {
  windows: [] as DesktopMiniAppWindow[],
  shown: new Map<string, DesktopMiniAppWindowContent>(),
  listeners: new Set<(windows: ReadonlyArray<DesktopMiniAppWindow>) => void>(),
  report() {
    for (const listener of this.listeners) listener([...this.windows])
  },
}
Object.defineProperty(window, "ivin", {
  configurable: true,
  value: {
    miniAppWindows: {
      open: (entry: DesktopMiniAppWindow) => {
        if (desktop.windows.some((one) => one.key === entry.key)) return
        desktop.windows.push(entry)
        desktop.report()
      },
      show: (key: string, content: DesktopMiniAppWindowContent) => desktop.shown.set(key, content),
      close: (key: string) => {
        desktop.windows = desktop.windows.filter((one) => one.key !== key)
        desktop.report()
      },
      list: () => Promise.resolve([...desktop.windows]),
      onChange: (listener: (windows: ReadonlyArray<DesktopMiniAppWindow>) => void) => {
        desktop.listeners.add(listener)
        return () => desktop.listeners.delete(listener)
      },
    },
  },
})

const bundle = {
  id: `${shopProject}/.ivin/apps/bundle`,
  scope: "project",
  projectPath: shopProject,
  name: "Bundle size",
  description: "The size of each chunk.",
  icon: "bundle",
  display: "window",
  accent: null,
  permissions: [],
  methods: [],
  commands: [],
  hasEdit: false,
  trust: "trusted",
  permissionsChanged: false,
  hash: "h1",
  runs: [],
} as const

test("a window mini-app opens in a window that holds its run until the window closes", async () => {
  const server = makeShopServer()
  server.miniApps.set({ apps: [bundle], invalid: [] })
  await mountApp(server)
  const key = `${bundle.id}\0\0${shopProject}`
  const held = key

  await page.getByRole("button", { name: "Project actions" }).click()
  await page.getByRole("menuitem", { name: "Mini-apps" }).click()
  await page
    .getByRole("button", { name: /Bundle size/ })
    .first()
    .click()

  await expect.poll(() => server.miniApps.held.get(held)).toBe(1)
  expect(desktop.windows).toEqual([{ key, appId: bundle.id, folder: null, project: shopProject }])
  await expect.element(page.getByRole("tab", { name: /Bundle size/ })).not.toBeInTheDocument()
  await expect.poll(() => desktop.shown.get(key)?.status.name).toBe("Bundle size")

  window.ivin.miniAppWindows.close(key)
  await expect.poll(() => server.miniApps.held.get(held) ?? 0).toBe(0)
})
