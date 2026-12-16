import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { activatePlugin, makeTestSession, testDateTime, testUiHost } from "@ivin/ui/plugin-testing"
import { UiHostProvider } from "@ivin/plugin-api/ui"
import type { UiHost } from "@ivin/plugin-api/ui"
import { activate } from "./ui.tsx"

type Status = ReturnType<UiHost["useSessionListStatus"]>

const mountPanel = async (status: Partial<Status>, withSession: boolean | "tab-only" = false) => {
  const Panel = activatePlugin(activate, "sessions")("sidebar.panel")
  const retry = vi.fn()
  const session = makeTestSession({ id: "s1", title: "Fix the export" })
  const host: UiHost = {
    ...testUiHost,
    useProjects: () => ({
      projects: [
        { path: "/p", name: "p", lastOpenedAt: testDateTime(0), folders: ["/p"], workspace: false },
      ],
      selectedPath: "/p",
    }),
    useSessions: () => (withSession === true ? [session] : []),
    useTabs: () => (withSession ? [{ sessionId: "s1", projectPath: "/p" }] : []),
    useSessionListStatus: () => ({ loaded: true, failed: false, retry, ...status }),
  }
  await render(
    <UiHostProvider host={host}>
      <Panel />
    </UiHostProvider>,
  )
  return { retry }
}

test("while the sessions load, the list shows placeholder rows and no empty message", async () => {
  await mountPanel({ loaded: false })
  await expect
    .element(page.getByRole("region", { name: "Sessions" }))
    .toHaveAttribute("aria-busy", "true")
  expect(page.getByText(/No session/).query()).toBeNull()
})

test("sessions that fail to load say so, with Retry", async () => {
  const { retry } = await mountPanel({ loaded: false, failed: true })
  await expect.element(page.getByText("The sessions could not be loaded.")).toBeVisible()
  expect(page.getByText(/No session/).query()).toBeNull()

  await page.getByRole("button", { name: "Retry" }).click()
  expect(retry).toHaveBeenCalledTimes(1)
})

test("a failure after the list loaded keeps its rows under a notice", async () => {
  const { retry } = await mountPanel({ failed: true }, true)
  await expect.element(page.getByText("Sessions may be out of date.")).toBeVisible()
  await expect.element(page.getByText("Fix the export")).toBeVisible()

  await page.getByRole("button", { name: "Retry" }).click()
  expect(retry).toHaveBeenCalledTimes(1)
})

test("tabs that arrive before their sessions show placeholder rows, not an empty panel", async () => {
  await mountPanel({}, "tab-only")
  await expect
    .element(page.getByRole("region", { name: "Sessions" }))
    .toHaveAttribute("aria-busy", "true")
})

test("with no open session, the Sessions heading still runs Go to session", async () => {
  const runCommand = vi.fn()
  const Panel = activatePlugin(activate, "sessions")("sidebar.panel")
  await render(
    <UiHostProvider host={{ ...testUiHost, useRunCommand: () => runCommand }}>
      <Panel />
    </UiHostProvider>,
  )
  await page
    .getByRole("region", { name: "Sessions" })
    .getByRole("button", { name: "Go to session" })
    .click()
  expect(runCommand).toHaveBeenCalledWith("session.goTo")
})

test("dragging a session's row above another moves its tab before that one", async () => {
  const Panel = activatePlugin(activate, "sessions")("sidebar.panel")
  const moves: Array<[string, string, string]> = []
  const host: UiHost = {
    ...testUiHost,
    useProjects: () => ({
      projects: [
        { path: "/p", name: "p", lastOpenedAt: testDateTime(0), folders: ["/p"], workspace: false },
      ],
      selectedPath: "/p",
    }),
    useSessions: () => [
      makeTestSession({ id: "s1", title: "Fix the export" }),
      makeTestSession({ id: "s2", title: "Add the import" }),
    ],
    useTabs: () => [
      { sessionId: "s1", projectPath: "/p" },
      { sessionId: "s2", projectPath: "/p" },
    ],
    useMoveTab: () => (tab, target, placement) =>
      void moves.push([
        "sessionId" in tab ? tab.sessionId : "",
        "sessionId" in target ? target.sessionId : "",
        placement,
      ]),
  }
  await render(
    <UiHostProvider host={host}>
      <Panel />
    </UiHostProvider>,
  )
  await expect.element(page.getByText("Add the import")).toBeVisible()
  const row = page.getByText("Add the import").element()
  const pointer = (target: EventTarget, type: string, clientY: number) =>
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientY }),
    )
  const from = row.getBoundingClientRect().top
  pointer(row, "pointerdown", from)
  pointer(window, "pointermove", from - 400)
  pointer(window, "pointerup", from - 400)

  await vi.waitFor(() => expect(moves).toEqual([["s2", "s1", "before"]]))
})
