import { RegistryProvider } from "@effect/atom-react"
import { expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import type { Todo, TranscriptItem } from "@ivin/contracts/transcript"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeAnnotationSlice } from "../../../core/fake-server/annotation.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { fakeTranscriptSlice } from "../../../core/fake-server/transcript.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { TranscriptView } from "./transcript-view.tsx"

const makeFakeServer = () => {
  const transcript = fakeTranscriptSlice()
  return composeFakeServer(
    fakeSessionSlice({ transcript: transcript.shared }),
    transcript,
    fakeSettingSlice(),
    fakeAnnotationSlice(),
    fakePluginSlice(),
  )
}

const STATUS = { p: "pending", i: "in_progress", c: "completed", x: "cancelled" } as const
// "ci" is a list whose first to-do is completed and whose second is in progress.
const todosOf = (statuses: string, textOf = (n: number) => `To-do ${n}`) =>
  statuses.split("").map((status, index): Todo => ({
    id: `${index + 1}`,
    text: textOf(index + 1),
    status: STATUS[status as keyof typeof STATUS],
  }))

const items = () => {
  let position = 0
  const base = (id: string) => ({
    id,
    sessionId: "s1",
    position: position++,
    at: Date.now() + position,
  })
  const message =
    (role: "user" | "assistant") =>
    (id: string): TranscriptItem => ({
      ...base(id),
      type: "message",
      role,
      text: id,
      images: [],
      steer: false,
    })
  const call = (id: string): Extract<TranscriptItem, { type: "tool_call" }> => ({
    ...base(id),
    type: "tool_call",
    toolCallId: id,
    name: `tool-${id}`,
    kind: "command",
    input: { command: `command ${id}` },
    status: "done",
    output: `output ${id}`,
  })
  return {
    user: message("user"),
    text: message("assistant"),
    call,
    list: (id: string, todos: ReadonlyArray<Todo>): TranscriptItem => ({
      ...call(id),
      kind: "todo",
      todos,
    }),
    failedList: (id: string): TranscriptItem => ({ ...call(id), kind: "todo", status: "error" }),
  }
}

const mount = async (seeded: TranscriptItem[], live = false) => {
  const server = makeFakeServer()
  server.seedItems("s1", seeded)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ height: 700 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId="s1" live={live} />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )
  return server
}

const headings = () =>
  page
    .getByTestId("turn-todo")
    .elements()
    .map((heading) => heading.textContent)
const turnLine = () => page.getByTestId("turn-line")
const left = () => page.getByTestId("todo-list")

test("a running turn shows each to-do above its steps, and never the calls that change the list", async () => {
  const { user, text, call, list } = items()
  const server = await mount(
    [user("u"), list("l1", todosOf("ipx")), text("Reading"), call("a")],
    true,
  )
  await expect.element(page.getByText("tool-a")).toBeVisible()
  expect(headings()).toEqual(["In progress: To-do 1", "To do: To-do 2", "Cancelled: To-do 3"])
  await expect.element(turnLine()).toMatchTextContent(/1\/3 to-dos/)
  expect(page.getByText("tool-l1").query()).toBeNull()

  server.pushItem(list("l2", todosOf("cix")))
  server.pushItem(text("Writing"))
  server.pushItem(call("b"))
  await expect.element(page.getByText("tool-b")).toBeVisible()
  await expect.element(turnLine()).toMatchTextContent(/2\/3 to-dos/)
  expect(page.getByText("Reading").query()).toBeNull()
  await page.getByRole("button", { name: /To-do 1/ }).click()
  await expect.element(page.getByText("Reading")).toBeVisible()
})

test("a turn whose list is empty shows its steps as a turn without a list", async () => {
  const { user, text, call, list } = items()
  await mount([user("u"), list("l1", []), text("Reading"), call("a")], true)
  await expect.element(page.getByText("Reading")).toBeVisible()
  expect(headings()).toEqual([])
  expect(turnLine().element().textContent).not.toContain("to-do")
})

test("a call that failed to change the list shows as any other call", async () => {
  const { user, text, list, failedList } = items()
  await mount([user("u"), list("l1", todosOf("i")), text("Updating"), failedList("l2")], true)
  await expect.element(page.getByText("tool-l2")).toBeVisible()
})

test("a list of 20 to-dos shows those around the one in progress, and the keyboard shows the others", async () => {
  const { user, call, list } = items()
  await mount([user("u"), list("l1", todosOf("cccccccci".padEnd(20, "p"))), call("a")], true)
  await expect.poll(() => headings().length).toBe(5)
  const earlier = page.getByTestId("earlier-todos")
  const more = page.getByTestId("more-todos")
  await expect.element(earlier).toMatchTextContent(/6 earlier to-dos/)
  await expect.element(more).toMatchTextContent(/9 more to-dos/)
  ;(more.element() as HTMLElement).focus()
  await userEvent.keyboard("{Enter}")
  await expect.poll(() => headings().length).toBe(14)
  expect(document.activeElement).toBe(more.element())
  await userEvent.keyboard("{Enter}")
  await expect.poll(() => headings().length).toBe(5)
})

test("a long list hides part of the to-dos checked off together", async () => {
  const { user, call, list } = items()
  await mount(
    [
      user("u"),
      list("l1", todosOf("i".padEnd(12, "p"))),
      call("a"),
      list("l2", todosOf("cccccccci".padEnd(12, "p"))),
      call("b"),
    ],
    true,
  )
  await expect.element(page.getByTestId("earlier-todos")).toHaveTextContent("6 earlier to-dos")
  expect(headings()[0]).toBe("Done: To-do 7Done: To-do 8")
})

test("a click on a to-do on several lines opens its steps without moving it", async () => {
  const { user, call, list, text } = items()
  const long = (n: number) => `To-do ${n} ${"with a title that goes on ".repeat(12)}`
  await mount([
    user("u"),
    list("l1", todosOf("ip", long)),
    text("Reading"),
    call("a"),
    list("l2", todosOf("cc", long)),
    text("Answer"),
  ])
  await turnLine().click()
  const heading = page.getByRole("button", { name: /To-do 1/ })
  const { top, height } = heading.element().getBoundingClientRect()
  expect(height).toBeGreaterThan(40)
  await heading.click()
  await expect.element(page.getByText("Reading")).toBeVisible()
  expect(heading.element().getBoundingClientRect().top).toBe(top)
})

test("an unfinished list stays under the ended turn until it is closed, and comes back when the agent changes it", async () => {
  const { user, call, list, text } = items()
  const server = await mount([
    user("u1"),
    list("l1", todosOf("cip")),
    call("a"),
    text("Stopping here"),
  ])
  await expect.element(left()).toMatchTextContent(/2 to-dos left/)
  await expect.element(left()).toMatchTextContent(/1\/3/)
  const line = left().getByRole("button", { name: /2 to-dos left/ })
  ;(line.element() as HTMLElement).focus()
  await userEvent.keyboard("{Enter}")
  await expect.element(line).toHaveAttribute("aria-expanded", "true")
  await expect.element(left().getByText("To-do 3")).toBeVisible()

  await userEvent.tab()
  await userEvent.keyboard("{Enter}")
  await expect.poll(() => left().query()).toBeNull()
  expect(server.closedTodoLists).toEqual(["l1"])
  await expect.poll(() => document.activeElement).toBe(turnLine().element())

  server.pushItem(user("u2"))
  server.pushItem(list("l2", todosOf("cci")))
  server.pushItem(text("Almost"))
  await expect.element(left()).toMatchTextContent(/1 to-do left/)
})

test("a list with nothing left to do leaves with the turn", async () => {
  const { user, call, list, text } = items()
  await mount([user("u"), list("l1", todosOf("cx")), call("a"), text("All done")])
  await expect.element(page.getByText("All done")).toBeVisible()
  expect(left().query()).toBeNull()
})
