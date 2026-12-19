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
  accent: null,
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
  await expect.poll(() => server.miniApps.held.get(`${stopped.id}\0\0${shopProject}`)).toBe(1)
})

test("a mini-app with no run opens on a Start button, and Start keeps the same tab and attach", async () => {
  const server = makeShopServer()
  server.miniApps.set({ apps: [stopped], invalid: [] })
  await mountApp(server)

  await page.getByRole("button", { name: "Project actions" }).click()
  await page.getByRole("menuitem", { name: "Mini-apps" }).click()
  await page
    .getByRole("button", { name: /Cluster pods/ })
    .first()
    .click()
  await page.getByRole("button", { name: "Start Cluster pods" }).click()

  await expect.poll(() => server.miniApps.calls.some((call) => call.call === "start")).toBe(true)
  expect(server.miniApps.held.get(`${stopped.id}\0\0${shopProject}`)).toBe(1)
  await expect.element(page.getByRole("tab", { name: /Cluster pods/ })).toBeVisible()
})

const clockId = "/home/.ivin/apps/clock"
const clock = (display: "page" | "background") => ({
  ...stopped,
  id: clockId,
  scope: "user" as const,
  projectPath: null,
  name: "Clock",
  display,
  runs: [
    {
      folder: clockId,
      projectPath: shopProject,
      sessionId: null,
      state: { _tag: "failed" as const, reason: "The shop run broke.", restarts: 0 },
    },
    {
      folder: clockId,
      projectPath: null,
      sessionId: null,
      state: { _tag: "failed" as const, reason: "The background run broke.", restarts: 0 },
    },
  ],
})

test.each([
  { from: "page", to: "background", before: "shop", after: "background" },
  { from: "background", to: "page", before: "background", after: "shop" },
] as const)(
  "a user mini-app's tab and output follow the run of its new display, $from to $to, and let the old run go",
  async ({ from, to, before, after }) => {
    const server = makeShopServer()
    server.miniApps.output(clockId, "shop output\n", clockId, shopProject)
    server.miniApps.output(clockId, "background output\n", clockId)
    server.miniApps.set({ apps: [clock(from)], invalid: [] })
    await mountApp(server)
    const heldBy = (project: string) => server.miniApps.held.get(`${clockId}\0\0${project}`) ?? 0
    const keyOf = { shop: shopProject, background: "" }

    await page.getByRole("button", { name: "Project actions" }).click()
    await page.getByRole("menuitem", { name: "Mini-apps" }).click()
    await page.getByRole("button", { name: /Clock/ }).first().click()
    await expect.element(page.getByText(`The ${before} run broke.`)).toBeInTheDocument()
    await expect.element(page.getByText(`${before} output`)).toBeInTheDocument()
    expect(heldBy(keyOf[before])).toBe(1)

    server.miniApps.set({ apps: [clock(to)], invalid: [] })

    await expect.element(page.getByText(`The ${after} run broke.`)).toBeInTheDocument()
    await expect.element(page.getByText(`${after} output`)).toBeInTheDocument()
    await expect.poll(() => heldBy(keyOf[before])).toBe(0)
    expect(heldBy(keyOf[after])).toBe(1)
  },
)
