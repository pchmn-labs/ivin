import { expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { activatePlugin, makeTestSession, testDateTime, testUiHost } from "@ivin/ui/plugin-testing"
import { UiHostProvider, type Session, type UiHost } from "@ivin/plugin-api/ui"
import { activate } from "./ui.tsx"

const Line = activatePlugin(activate, "child-sessions")("composer.above")

const child = (id: string, given: Partial<Session> = {}) =>
  makeTestSession({ id, title: `Child ${id}`, parentSessionId: "me", ...(given as object) })

const mount = async (
  given: {
    sessions?: ReadonlyArray<Session>
    parent?: Session
    restore?: () => Promise<string | null>
    unsent?: boolean
  },
  me: Session = makeTestSession({ id: "me", title: "Me" }),
) => {
  const calls: string[] = []
  const host: UiHost = {
    ...testUiHost,
    useSessions: () => given.sessions ?? [],
    useParentSession: () => given.parent,
    useTellParent: () =>
      given.unsent ? { parentId: "p", tellParent: true, setTellParent: () => {} } : null,
    useOpenTab: () => (sessionId) => void calls.push(`open ${sessionId}`),
    useRestoreSession: () => async (session) => {
      calls.push(`restore ${session.id}`)
      return (await given.restore?.()) ?? null
    },
  }
  const ui = (session: Session) => (
    <UiHostProvider host={host}>
      <Line key={session.id} session={session} isEmptyComposer={() => false} />
    </UiHostProvider>
  )
  const { rerender } = await render(ui(me))
  return { calls, show: (session: Session) => rerender(ui(session)) }
}

const line = () => page.getByTestId("child-sessions-line").getByRole("button").first()
const rows = () => page.getByTestId("child-sessions-row")
const archived = makeTestSession({ id: "p", title: "The parent", archivedAt: testDateTime(1) })

test("the only related session opens from the line", async () => {
  const { calls } = await mount({ sessions: [child("a")] })
  await line().click()
  expect(calls).toEqual(["open a"])
})

test("one of several related sessions opens from the unfolded list with the keyboard", async () => {
  const { calls } = await mount({ sessions: [child("a"), child("b")] })
  await line().click()
  await expect.element(rows().nth(1)).toBeVisible()
  ;(rows().nth(1).element() as HTMLElement).focus()
  await userEvent.keyboard("{Enter}")
  expect(calls).toEqual(["open b"])
})

test("an archived parent is restored before it opens", async () => {
  const { calls } = await mount({ parent: archived })
  await line().click()
  await expect.poll(() => calls).toEqual(["restore p", "open p"])
})

test("a parent that could not be restored does not open, and the line says why", async () => {
  const { calls } = await mount({
    parent: archived,
    restore: async () => "The session was not restored.",
  })
  await line().click()
  await expect.element(page.getByText("The session was not restored.")).toBeVisible()
  expect(calls).toEqual(["restore p"])
})

test("the list stays unfolded after a session switch, and starts folded while the agent waits", async () => {
  const me = makeTestSession({ id: "switched", title: "Me" })
  const mine = (id: string) => child(id, { parentSessionId: "switched" })
  const other = makeTestSession({ id: "other", title: "Other" })
  const { show } = await mount({ sessions: [mine("a"), mine("b")] }, me)
  await line().click()
  await show(other)
  await expect.element(page.getByTestId("child-sessions-line")).not.toBeInTheDocument()
  await show(me)
  await expect.element(line()).toHaveAttribute("aria-expanded", "true")

  await show({ ...me, status: "waiting", statusChangedAt: testDateTime(5) })
  await expect.element(line()).toHaveAttribute("aria-expanded", "false")
})

test("a child session's line leaves its parent to the composer's sheet until the first message", async () => {
  await mount({ parent: archived, unsent: true, sessions: [child("a")] })
  await expect.element(line().getByText("Child session", { exact: true })).toBeVisible()
  await expect.element(page.getByText("The parent")).not.toBeInTheDocument()
})
