import { RegistryProvider } from "@effect/atom-react"
import { DateTime } from "effect"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { composeFakeServer, makeFakeClock } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeTabSlice } from "../../../core/fake-server/tab.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { TabView } from "./tab-view.tsx"

const makeTabViewServer = () => {
  const clock = makeFakeClock()
  const project = fakeProjectSlice({
    project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) },
    clock,
  })
  const session = fakeSessionSlice({ clock })
  const tab = fakeTabSlice({ sessions: session.sessions, hasProject: project.hasProject })
  return composeFakeServer(project, session, tab)
}

test("the empty message waits for the tab list to load", async () => {
  const server = makeTabViewServer()
  const list = server.holdNextTabList()
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <TabView projectPath="/p" />
    </RegistryProvider>,
  )
  await vi.waitFor(() => expect(server.callsOf("tab.list")).toBe(1))
  expect(page.getByText(/No session open/).query()).toBeNull()

  list.release()
  await expect.element(page.getByText(/No session open/)).toBeVisible()
})

test("with no session open, New session starts one and opens its tab", async () => {
  const server = makeTabViewServer()
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <TabView projectPath="/p" />
    </RegistryProvider>,
  )
  await page.getByRole("button", { name: "New session" }).click()
  await vi.waitFor(() => expect(server.callsOf("session.create")).toBe(1))
  await expect.element(page.getByRole("tabpanel")).toBeVisible()
})
