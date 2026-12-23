import { RegistryProvider } from "@effect/atom-react"
import { useState } from "react"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { SessionView } from "./session-view.tsx"
import { field } from "./test-composer.tsx"
import { makeSessionServer } from "./test-session-server.ts"

const mount = async () => {
  const server = makeSessionServer()
  server.openProject("/p")
  for (const session of [
    makeTestSession({ id: "parent", title: "Fix the orders page", started: true }),
    makeTestSession({
      id: "child",
      title: "New session",
      parentSessionId: "parent",
      started: false,
    }),
  ])
    server.sessions.set(session.id, session)
  function Switcher() {
    const [shown, setShown] = useState("child")
    return (
      <>
        <button onClick={() => setShown("parent")}>Show parent</button>
        <button onClick={() => setShown("child")}>Show child</button>
        <SessionView projectPath="/p" sessionId={shown} />
      </>
    )
  }
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={builtinPlugins}>
        <Switcher />
      </PluginsProvider>
    </RegistryProvider>,
  )
  return server
}

const sheet = () => page.getByTestId("composer-child")
const tell = () => page.getByRole("checkbox", { name: "Tell the parent session when done" })

test("a child's choice not to tell its parent, made with the keyboard, survives a session switch and a failed send, and goes once sent", async () => {
  const server = await mount()
  await expect.element(sheet().getByText(/Fix the orders page/)).toBeVisible()
  await expect.element(tell()).toBeChecked()
  await field().fill("review it")
  await userEvent.tab({ shift: true })
  await expect.element(tell()).toHaveFocus()
  await userEvent.keyboard(" ")
  await expect.element(tell()).not.toBeChecked()

  await page.getByRole("button", { name: "Show parent" }).click()
  await expect.element(sheet()).not.toBeInTheDocument()
  await page.getByRole("button", { name: "Show child" }).click()
  await expect.element(tell()).not.toBeChecked()
  await expect.element(field().getByText("review it")).toBeVisible()

  const send = server.holdNextSend()
  await page.getByRole("button", { name: "Send" }).click()
  send.fail()
  await expect.element(page.getByRole("alert")).toBeVisible()
  await expect.element(tell()).not.toBeChecked()
  await expect.element(field().getByText("review it")).toBeVisible()

  await page.getByRole("alert").getByRole("button", { name: "Retry" }).click()
  await expect.element(sheet()).not.toBeInTheDocument()
  await vi.waitFor(() =>
    expect(server.sentMessages.map(({ tellParent }) => tellParent)).toEqual([false, false]),
  )
})

test("a child whose parent is gone says so, and offers no choice", async () => {
  const server = await mount()
  await expect.element(tell()).toBeVisible()
  server.archiveSession("parent")
  await expect.element(sheet().getByText(/archived or deleted/)).toBeVisible()
  await expect.element(tell()).not.toBeInTheDocument()
})

test("the choice goes while the agent starts, and comes back when it did not start", async () => {
  const server = await mount()
  await expect.element(tell()).toBeVisible()
  server.setStatus("child", "working")
  await expect.element(sheet()).not.toBeInTheDocument()
  server.sessions.set("child", { ...server.sessions.get("child")!, started: true })
  server.setStatus("child", "failed")
  await expect.element(tell()).toBeVisible()
})
