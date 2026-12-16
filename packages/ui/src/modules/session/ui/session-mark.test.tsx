import { RegistryProvider } from "@effect/atom-react"
import type { BackgroundTask, SessionStatus } from "@ivin/contracts/session"
import { DateTime } from "effect"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../../../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { SessionMark } from "./session-mark.tsx"

test.each([
  ["question", "Waiting for your answer"],
  ["approval", "Waiting for you"],
] as const)("a session waiting on a %s says what it waits for", async (waitingFor, label) => {
  await render(<SessionMark status="waiting" waitingFor={waitingFor} harness="claude" />)
  await expect.element(page.getByText(label)).toBeInTheDocument()
  expect(document.querySelector(".iv-session-mark")?.getAttribute("data-waiting-for")).toBe(
    waitingFor,
  )
})

test("a status change keeps the project's icon, so its size change can transition", async () => {
  const server = makeFakeServer({
    project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  const tasks: BackgroundTask[] = [
    { taskId: "t", kind: "command", description: "watch", itemId: "i", toolCallId: "c", at: 0 },
  ]
  const mark = (status: SessionStatus) => (
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <SessionMark status={status} harness="claude" projectPath="/p" tasks={tasks} />
    </RegistryProvider>
  )
  const screen = await render(mark("working"))
  const icon = () => document.querySelector(".iv-session-mark__project > *")
  await expect.poll(icon).not.toBeNull()
  const working = icon()
  expect(getComputedStyle(working!).scale).not.toBe("none")
  for (const status of ["in_background", "idle"] as const) {
    await screen.rerender(mark(status))
    await expect.poll(() => document.querySelector(`[data-status="${status}"]`)).not.toBeNull()
    expect(icon()).toBe(working)
  }
})
