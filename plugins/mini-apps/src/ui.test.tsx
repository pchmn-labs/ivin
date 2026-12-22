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
  accent: null,
  permissions: ["composer.propose"],
  methods: [],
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

  expect(fn.start).toHaveBeenCalledWith(appId, undefined, project)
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
    projectPath: null,
    sessionId: null,
    state: { _tag: "failed", reason: "Exited 3 times in 60 seconds.", restarts: 3 },
  }
  const host = hostOf([miniApp({ runs: [failed] })], fn, {
    useMiniAppRun: () => ({ run: failed, failure: undefined }),
    useMiniAppOutput: () => "TypeError: Cannot read properties of undefined (reading 'token')",
  })
  await render(
    <UiHostProvider host={host}>
      <MiniAppView {...viewProps} />
    </UiHostProvider>,
  )

  await expect.element(page.getByText("Exited 3 times in 60 seconds.")).toBeVisible()
  await expect
    .element(page.getByText("Cannot read properties of undefined", { exact: false }))
    .toBeVisible()
  await page.getByRole("button", { name: "Retry" }).click()

  expect(fn.restart).toHaveBeenCalledWith(appId, project, project)
})

test("the trust sheet trusts the hash it shows, and holds no run until then", async () => {
  const fn = calls()
  const held = vi.fn()
  const host = hostOf([miniApp({ trust: "new" })], fn, {
    useMiniAppRun: (...args) => {
      held(...args)
      return { run: undefined, failure: undefined }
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
  expect(held).toHaveBeenCalledWith(appId, undefined, false, expect.any(String), project)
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
    projectPath: null,
    sessionId: "s1",
    state: { _tag: "installing" },
  }
  const host = hostOf([miniApp({ runs: [editRun] })], fn, {
    useMiniAppRun: (...args) => {
      held(...args)
      return { run: editRun, failure: undefined }
    },
  })
  await render(
    <UiHostProvider host={host}>
      <MiniAppView {...viewProps} />
    </UiHostProvider>,
  )

  expect(held).toHaveBeenCalledWith(
    appId,
    "/work/ivin-worktrees/restart",
    true,
    expect.any(String),
    project,
  )
})

test("a stopped mini-app's tab offers Start, centred, and starts it", async () => {
  const fn = calls()
  const stopped: MiniAppRun = {
    folder: project,
    projectPath: null,
    sessionId: null,
    state: { _tag: "stopped" },
  }
  const host = hostOf([miniApp()], fn, {
    useMiniAppRun: () => ({ run: stopped, failure: undefined }),
  })
  await render(
    <UiHostProvider host={host}>
      <MiniAppView {...viewProps} />
    </UiHostProvider>,
  )

  await expect.element(page.getByText("Starting", { exact: false })).not.toBeInTheDocument()
  await page.getByRole("button", { name: "Start Cluster pods" }).click()

  expect(fn.start).toHaveBeenCalledWith(appId, undefined, project)
})

test("a failed edit-mode run offers to start edit mode again, not a restart", async () => {
  const fn = calls()
  const failed: MiniAppRun = {
    folder: "/work/ivin-worktrees/restart",
    projectPath: null,
    sessionId: "s1",
    state: { _tag: "failed", reason: "Exited 3 times in 60 seconds.", restarts: 3 },
  }
  const host = hostOf([miniApp({ runs: [failed] })], fn, {
    useMiniAppRun: () => ({ run: failed, failure: undefined }),
  })
  await render(
    <UiHostProvider host={host}>
      <MiniAppView {...viewProps} />
    </UiHostProvider>,
  )

  await page.getByRole("button", { name: "Start edit mode again" }).click()

  expect(fn.startEdit).toHaveBeenCalledWith(appId, "s1")
  expect(fn.restart).not.toHaveBeenCalled()
})

test("an attach refused for a copy that differs from the trusted version says so", async () => {
  const fn = calls()
  const host = hostOf([miniApp()], fn, {
    useMiniAppRun: () => ({
      run: undefined,
      failure: { kind: "notTrusted", text: "This copy differs from the version you trusted." },
    }),
  })
  await render(
    <UiHostProvider host={host}>
      <MiniAppView {...viewProps} />
    </UiHostProvider>,
  )

  await expect
    .element(page.getByText("This copy differs from the version you trusted."))
    .toBeVisible()
})

test("a mini-app view retries a refused attach when its listing changes", async () => {
  const fn = calls()
  const retryOn: Array<string | undefined> = []
  const view = (app: MiniApp) => (
    <UiHostProvider
      host={hostOf([app], fn, {
        useMiniAppRun: (_appId, _folder, _enabled, retry) => {
          retryOn.push(retry)
          return { run: undefined, failure: undefined }
        },
      })}
    >
      <MiniAppView {...viewProps} />
    </UiHostProvider>
  )
  const screen = await render(view(miniApp()))
  await screen.rerender(view(miniApp()))
  const same = new Set(retryOn)
  await screen.rerender(view(miniApp({ hash: "hash-2" })))

  expect(same.size).toBe(1)
  await vi.waitFor(() => expect(new Set(retryOn).size).toBe(2))
})
