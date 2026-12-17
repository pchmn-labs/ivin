import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { makeShopServer, mountApp, shopProject } from "./test-app.tsx"

const stopped = {
  id: `${shopProject}/.ivin/apps/pods`,
  scope: "project",
  projectPath: shopProject,
  name: "Cluster pods",
  description: "The staging cluster's pods.",
  icon: "pods",
  display: "page",
  permissions: [],
  commands: [],
  hasEdit: true,
  trust: "trusted",
  permissionsChanged: false,
  hash: "h1",
  runs: [],
} as const

test("Mini-apps in the project actions opens the list, and a card opens the mini-app in its own tab that holds its run", async () => {
  const server = makeShopServer()
  server.miniApps.set({ apps: [stopped], invalid: [] })
  await mountApp(server)

  await page.getByRole("button", { name: "Project actions" }).click()
  await page.getByRole("menuitem", { name: "Mini-apps" }).click()
  await page
    .getByRole("button", { name: /Cluster pods/ })
    .first()
    .click()

  await expect.element(page.getByRole("tab", { name: /Cluster pods/ })).toBeVisible()
  await expect.poll(() => server.miniApps.held.get(`${stopped.id}\0`)).toBe(1)
})
