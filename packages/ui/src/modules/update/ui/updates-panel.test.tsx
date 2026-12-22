import { RegistryProvider } from "@effect/atom-react"
import type { SessionStatus } from "@ivin/contracts/session"
import type { UpdateState } from "@ivin/contracts/update"
import { DateTime } from "effect"
import { afterEach, expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { AppState, untilOpenSessions } from "../../../core/test-app-state.tsx"
import { updateStateAtom } from "../atoms/update-state.ts"
import { UpdatesPanel } from "./updates-panel.tsx"

const idle: UpdateState = { kind: "idle", current: "0.3.2" }

const ready: UpdateState = {
  kind: "ready",
  current: "0.3.2",
  version: "0.4.0",
  notes: "### Features\n\n- background tasks",
  url: "https://github.com/pchmn-labs/ivin/releases/tag/v0.4.0",
}

const desktop = {
  restartToUpdate: vi.fn(() => Promise.resolve()),
  checkForUpdates: vi.fn(() => Promise.resolve<UpdateState>(idle)),
}

afterEach(() => {
  vi.clearAllMocks()
  Reflect.deleteProperty(window, "ivin")
})

const show = async (state: UpdateState | null, agents: ReadonlyArray<SessionStatus> = []) => {
  Object.assign(window, { ivin: desktop })
  const server = composeFakeServer(
    fakeProjectSlice({
      project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) },
    }),
    fakeSessionSlice(),
  )
  agents.forEach((status, index) =>
    server.sessions.set(
      `s${index}`,
      makeTestSession({ id: `s${index}`, title: `Session ${index}`, status }),
    ),
  )
  await render(
    <RegistryProvider
      initialValues={[
        [serverClientLayerAtom, server.layer],
        [updateStateAtom, state],
      ]}
    >
      <AppState />
      <UpdatesPanel />
    </RegistryProvider>,
  )
  // The restart reads the running agents, which nothing on screen shows.
  await untilOpenSessions(agents.length)
}

test("nothing shows before the desktop app has answered", async () => {
  await show(null)
  await expect.element(page.getByRole("button")).not.toBeInTheDocument()
})

test("Check for updates says ivin is up to date when nothing newer exists", async () => {
  await show(idle)
  await expect.element(page.getByText("0.3.2")).toBeVisible()
  await expect.element(page.getByText("ivin is up to date.")).not.toBeInTheDocument()

  await page.getByRole("button", { name: "Check for updates" }).click()

  await expect.element(page.getByText("ivin is up to date.")).toBeVisible()
  expect(desktop.checkForUpdates).toHaveBeenCalledOnce()
})

test("a check in progress disables the button", async () => {
  await show({ kind: "checking", current: "0.3.2" })
  await expect.element(page.getByText("Checking for updates…")).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Check for updates" })).toBeDisabled()
})

test("a download shows its percentage and the release notes", async () => {
  await show({ ...ready, kind: "downloading", percent: 73 })
  await expect.element(page.getByText("Downloading ivin 0.4.0… 73%")).toBeVisible()
  await expect
    .element(page.getByRole("progressbar", { name: "Downloading ivin 0.4.0" }))
    .toHaveAttribute("value", "73")
  await expect.element(page.getByText("background tasks")).toBeVisible()
  await expect.element(page.getByRole("button", { name: "Check for updates" })).toBeDisabled()
})

test("a ready update shows its notes, and Restart to update restarts at once with no agent running", async () => {
  await show(ready, ["idle"])
  await expect.element(page.getByText("ivin 0.4.0 is ready. Restart to update.")).toBeVisible()
  await expect.element(page.getByText("What's new in 0.4.0")).toBeVisible()
  await expect.element(page.getByRole("link", { name: "View release on GitHub" })).toBeVisible()

  await page.getByRole("button", { name: "Restart to update" }).click()

  await vi.waitFor(() => expect(desktop.restartToUpdate).toHaveBeenCalledOnce())
})

test("with an agent running, Restart to update asks first", async () => {
  await show(ready, ["working"])

  await page.getByRole("button", { name: "Restart to update" }).click()

  const dialog = page.getByRole("dialog", { name: "Restart ivin to update to 0.4.0?" })
  await expect.element(dialog.getByText("Session 0")).toBeVisible()
  await page.getByRole("button", { name: "Restart and update" }).click()
  await vi.waitFor(() => expect(desktop.restartToUpdate).toHaveBeenCalledOnce())
})

test("a failed update says why, and Retry checks again", async () => {
  await show({ kind: "failed", current: "0.3.2", reason: "network" })
  await expect.element(page.getByText(/could not reach GitHub/)).toBeVisible()

  await page.getByRole("button", { name: "Retry" }).click()

  await vi.waitFor(() => expect(desktop.checkForUpdates).toHaveBeenCalledOnce())
})

test("a build that does not update itself says so, with no button", async () => {
  await show({ kind: "unavailable", current: "0.3.2" })
  await expect.element(page.getByText("This build of ivin does not update itself.")).toBeVisible()
  await expect.element(page.getByRole("button")).not.toBeInTheDocument()
})
