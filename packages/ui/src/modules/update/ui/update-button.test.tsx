import { RegistryProvider } from "@effect/atom-react"
import type { HarnessVersion } from "@ivin/contracts/server"
import type { SessionStatus } from "@ivin/contracts/session"
import type { UpdateState } from "@ivin/contracts/update"
import { DateTime } from "effect"
import { afterEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeServerSlice } from "../../../core/fake-server/server.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { updateStateAtom } from "../atoms/update-state.ts"
import { UpdateButton } from "./update-button.tsx"
import { AppState, untilOpenSessions } from "../../../core/test-app-state.tsx"

const ready: UpdateState = {
  kind: "ready",
  current: "0.3.2",
  version: "0.4.0",
  notes: "### Features\n\n- background tasks",
  url: "https://github.com/pchmn-labs/ivin/releases/tag/v0.4.0",
}

const desktop = {
  restartToUpdate: vi.fn(() => Promise.resolve()),
  checkForUpdates: vi.fn(() => Promise.resolve(ready)),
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
    fakeServerSlice(),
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
      <UpdateButton />
    </RegistryProvider>,
  )
  // The click reads the running agents, which nothing on screen shows.
  await untilOpenSessions(agents.length)
  return server
}

test("a ready update shows Restart to update, with the release notes on hover, and clicking restarts", async () => {
  await show(ready, ["idle"])
  const button = page.getByRole("button", { name: "Restart to update" })

  await button.hover()
  await expect.element(page.getByText("ivin 0.4.0 is ready. Restart to update.")).toBeVisible()
  await expect.element(page.getByText("background tasks")).toBeVisible()

  await button.click()
  await vi.waitFor(() => expect(desktop.restartToUpdate).toHaveBeenCalledOnce())
})

test("a failed update says why and offers Retry, which checks again", async () => {
  await show({ kind: "failed", current: "0.3.2", reason: "notWritable" })

  await page.getByRole("button", { name: "Update failed" }).hover()

  await expect.element(page.getByText(/Move ivin to a folder you can write to/)).toBeVisible()
  await page.getByRole("button", { name: "Retry" }).click()
  await vi.waitFor(() => expect(desktop.checkForUpdates).toHaveBeenCalledOnce())
})

const claude: HarnessVersion = {
  harness: "claude",
  installed: "2.1.340",
  available: "2.1.354",
  updating: false,
  failure: null,
}

test("an agent's update turns ivin's into an icon until the list it was updated from closes", async () => {
  const server = await show(ready)
  const ivin = page.getByRole("button", { name: "Restart to update" })
  await expect.element(ivin).toHaveTextContent("Update")

  server.setHarnessVersions([claude])
  await page.getByRole("button", { name: "Agent updates: Claude" }).click()
  await expect.element(ivin).not.toHaveTextContent("Update")
  await page.getByRole("button", { name: "Update Claude" }).click()
  await vi.waitFor(() => expect(server.updatedHarnesses).toEqual(["claude"]))

  server.setHarnessVersions([{ ...claude, installed: "2.1.354", available: null }])
  await expect.element(page.getByRole("img", { name: "Claude is up to date" })).toBeVisible()
  await expect.element(ivin).not.toHaveTextContent("Update")

  await userEvent.keyboard("{Escape}")
  await expect.element(ivin).toHaveTextContent("Update")
  await expect.element(page.getByRole("button", { name: /Agent updates/ })).not.toBeInTheDocument()
})

test("an update that broke the agent says so in the list and can be tried again", async () => {
  const server = await show(null)
  server.setHarnessVersions([claude])
  await page.getByRole("button", { name: "Agent updates: Claude" }).click()

  server.setHarnessVersions([{ ...claude, installed: null, available: null, failure: "update" }])

  await expect.element(page.getByText(/Claude was not updated/)).toBeVisible()
  await page.getByRole("button", { name: "Update Claude" }).click()
  await vi.waitFor(() => expect(server.updatedHarnesses).toEqual(["claude"]))
})
