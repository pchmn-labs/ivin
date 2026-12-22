import { RegistryContext, RegistryProvider } from "@effect/atom-react"
import type { UpdateState } from "@ivin/contracts/update"
import { DateTime } from "effect"
import type { AtomRegistry } from "effect/reactivity"
import { useContext, useEffect } from "react"
import { afterEach, expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import {
  NotificationProvider,
  NotificationViewport,
} from "../../../core/components/notification/notification.tsx"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { updateStateAtom } from "../atoms/update-state.ts"
import { UpdateReadyNotice } from "./update-ready-notice.tsx"

const ready: UpdateState = {
  kind: "ready",
  current: "0.3.2",
  version: "0.4.0",
  notes: "",
  url: "https://github.com/pchmn-labs/ivin/releases/tag/v0.4.0",
}

const desktop = { restartToUpdate: vi.fn(() => Promise.resolve()) }

afterEach(() => {
  vi.clearAllMocks()
  Reflect.deleteProperty(window, "ivin")
})

let registry: AtomRegistry.AtomRegistry | null = null

function Registry() {
  const value = useContext(RegistryContext)
  useEffect(() => {
    registry = value
  }, [value])
  return null
}

const show = async (state: UpdateState) => {
  Object.assign(window, { ivin: desktop })
  const server = composeFakeServer(
    fakeProjectSlice({
      project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) },
    }),
    fakeSessionSlice(),
  )
  await render(
    <RegistryProvider
      initialValues={[
        [serverClientLayerAtom, server.layer],
        [updateStateAtom, state],
      ]}
    >
      <NotificationProvider>
        <Registry />
        <UpdateReadyNotice />
        <NotificationViewport />
      </NotificationProvider>
    </RegistryProvider>,
  )
}

test("a ready update says so once, and its Restart restarts", async () => {
  await show(ready)

  await expect.element(page.getByText("ivin 0.4.0 is ready to install.")).toBeVisible()
  registry!.set(updateStateAtom, { ...ready })
  await page.getByRole("button", { name: "Restart" }).click()

  await vi.waitFor(() => expect(desktop.restartToUpdate).toHaveBeenCalledOnce())
  await expect.element(page.getByText("ivin 0.4.0 is ready to install.")).not.toBeInTheDocument()
})

test("a newer ready version says so again", async () => {
  await show(ready)
  await expect.element(page.getByText("ivin 0.4.0 is ready to install.")).toBeVisible()

  registry!.set(updateStateAtom, { ...ready, version: "0.4.1" })

  await expect.element(page.getByText("ivin 0.4.1 is ready to install.")).toBeVisible()
})

test("an update still downloading says nothing", async () => {
  await show({ ...ready, kind: "downloading", percent: 40 })

  await expect.element(page.getByText(/is ready/)).not.toBeInTheDocument()
})
