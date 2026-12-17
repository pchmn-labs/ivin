import { UiHostProvider } from "@ivin/plugin-api/ui"
import type { MiniApp, MiniAppRun, Session, UiHost } from "@ivin/plugin-api/ui"
import { testUiHost } from "@ivin/ui/plugin-testing"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { MiniAppList } from "./ui/mini-app-list.tsx"
import { MiniAppView } from "./ui/mini-app-view.tsx"
import { appViewParams } from "./rules/app-params.ts"

const project = "/work/ivin"
const appId = `${project}/.ivin/apps/pods`

const miniApp = (change: Partial<MiniApp> = {}): MiniApp => ({
  id: appId,
  scope: "project",
  projectPath: project,
  name: "Cluster pods",
  description: "The staging cluster's pods.",
  icon: "pods",
  display: "page",
  permissions: ["composer.propose"],
  commands: [],
  hasEdit: true,
  trust: "trusted",
  permissionsChanged: false,
  hash: "hash-1",
  runs: [],
  ...change,
})

const session = {
  id: "s1",
  projectPath: project,
  archivedAt: null,
  title: "Add a restart button",
  workingFolder: "/work/ivin-worktrees/restart",
} as Session

const calls = () => ({
  start: vi.fn().mockResolvedValue(undefined),
  stop: vi.fn().mockResolvedValue(undefined),
  restart: vi.fn().mockResolvedValue(undefined),
  trust: vi.fn().mockResolvedValue(undefined),
  trustProject: vi.fn().mockResolvedValue(undefined),
  startEdit: vi.fn().mockResolvedValue(undefined),
})

const hostOf = (
  apps: ReadonlyArray<MiniApp>,
  fn: ReturnType<typeof calls>,
  extra: Partial<UiHost> = {},
): UiHost => ({
  ...testUiHost,
  useProjects: () => ({ projects: [], selectedPath: project }),
  useSessions: () => [session],
  useMiniApps: () => ({ apps, invalid: [] }),
  useStartMiniApp: () => fn.start,
  useStopMiniApp: () => fn.stop,
  useRestartMiniApp: () => fn.restart,
  useTrustMiniApp: () => fn.trust,
  useTrustProjectFully: () => fn.trustProject,
  useStartMiniAppEdit: () => fn.startEdit,
  ...extra,
})

const viewProps = {
  params: appViewParams(appId, project),
  placement: "page",
  close: () => {},
} as const

test("Start in a card's menu starts that mini-app", async () => {
  const fn = calls()
  await render(
    <UiHostProvider host={hostOf([miniApp()], fn)}>
      <MiniAppList />
    </UiHostProvider>,
  )

  await page.getByRole("button", { name: "Cluster pods actions" }).click()
  await page.getByRole("menuitem", { name: "Start" }).click()

  expect(fn.start).toHaveBeenCalledWith(appId)
})

test("a session picked in the menu starts edit mode from it", async () => {
  const fn = calls()
  await render(
    <UiHostProvider host={hostOf([miniApp()], fn)}>
      <MiniAppList />
    </UiHostProvider>,
  )

  await page.getByRole("button", { name: "Cluster pods actions" }).click()
  await page.getByRole("menuitemradio", { name: /Add a restart button/ }).click()

  expect(fn.startEdit).toHaveBeenCalledWith(appId, "s1")
})

test("a failed mini-app shows why it stopped, with its output, and Retry restarts it", async () => {
  const fn = calls()
  const failed: MiniAppRun = {
    folder: project,
    sessionId: null,
    state: { _tag: "failed", reason: "exited", restarts: 3 },
  }
  const host = hostOf([miniApp({ runs: [failed] })], fn, {
    useMiniAppRun: () => failed,
    useMiniAppOutput: () => "TypeError: Cannot read properties of undefined (reading 'token')",
  })
  await render(
    <UiHostProvider host={host}>
      <MiniAppView {...viewProps} />
    </UiHostProvider>,
  )

  await expect.element(page.getByText("It exited 3 times in a row", { exact: false })).toBeVisible()
  await expect
    .element(page.getByText("Cannot read properties of undefined", { exact: false }))
    .toBeVisible()
  await page.getByRole("button", { name: "Retry" }).click()

  expect(fn.restart).toHaveBeenCalledWith(appId, project)
})

test("the trust sheet trusts the hash it shows, and holds no run until then", async () => {
  const fn = calls()
  const held = vi.fn()
  const host = hostOf([miniApp({ trust: "new" })], fn, {
    useMiniAppRun: (...args) => {
      held(...args)
      return undefined
    },
  })
  await render(
    <UiHostProvider host={host}>
      <MiniAppView {...viewProps} />
    </UiHostProvider>,
  )

  await expect.element(page.getByText("Run “Cluster pods” from this project?")).toBeVisible()
  await page.getByRole("button", { name: "Trust this version" }).click()

  expect(fn.trust).toHaveBeenCalledWith(appId, "hash-1")
  expect(fn.trustProject).not.toHaveBeenCalled()
  expect(held).toHaveBeenCalledWith(appId, undefined, false)
})

test("Trust all changes trusts the version and then the whole project, unless the permissions changed", async () => {
  const fn = calls()
  const view = (app: MiniApp) => (
    <UiHostProvider host={hostOf([app], fn)}>
      <MiniAppView {...viewProps} />
    </UiHostProvider>
  )
  const screen = await render(view(miniApp({ trust: "changed" })))

  await page.getByRole("button", { name: "Trust all changes" }).click()

  expect(fn.trust).toHaveBeenCalledWith(appId, "hash-1")
  await vi.waitFor(() => expect(fn.trustProject).toHaveBeenCalledWith(project))

  await screen.rerender(view(miniApp({ trust: "changed", permissionsChanged: true })))
  await expect
    .element(page.getByRole("button", { name: "Trust all changes" }))
    .not.toBeInTheDocument()
})

test("a mini-app view holds its run, from the edit-mode folder once there is one", async () => {
  const fn = calls()
  const held = vi.fn()
  const editRun: MiniAppRun = {
    folder: "/work/ivin-worktrees/restart",
    sessionId: "s1",
    state: { _tag: "installing" },
  }
  const host = hostOf([miniApp({ runs: [editRun] })], fn, {
    useMiniAppRun: (...args) => {
      held(...args)
      return editRun
    },
  })
  await render(
    <UiHostProvider host={host}>
      <MiniAppView {...viewProps} />
    </UiHostProvider>,
  )

  expect(held).toHaveBeenCalledWith(appId, "/work/ivin-worktrees/restart", true)
})
