import { RegistryProvider } from "@effect/atom-react"
import type { SessionStatus } from "@ivin/contracts/session"
import { DateTime } from "effect"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { composeFakeServer, makeFakeClock } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { fakeTabSlice } from "../../../core/fake-server/tab.ts"
import { fakeTerminalSlice } from "../../../core/fake-server/terminal.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { SessionActionDialog } from "../../session/ui/session-action-dialog.tsx"
import { TestTabBar } from "./test-tab-bar.tsx"

const setup = async (
  statuses: Readonly<Record<string, SessionStatus>>,
  grouped: ReadonlyArray<string> = [],
  notLoaded: ReadonlyArray<string> = [],
) => {
  const clock = makeFakeClock()
  const project = fakeProjectSlice({
    project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) },
    clock,
  })
  const setting = fakeSettingSlice()
  const session = fakeSessionSlice({ clock })
  const tab = fakeTabSlice({ sessions: session.sessions, hasProject: project.hasProject })
  const terminal = fakeTerminalSlice({ clock, sessions: session.sessions })
  const server = composeFakeServer(project, setting, session, tab, terminal)
  for (const [id, status] of Object.entries(statuses)) {
    server.sessions.set(id, makeTestSession({ id, projectPath: "/p", title: id, status }))
    server.openTab(id)
  }
  if (grouped.length > 0) server.groupTabs("/p", "Checkout", grouped)
  for (const id of notLoaded) server.sessions.delete(id)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <TestTabBar projectPath="/p" />
      <SessionActionDialog />
    </RegistryProvider>,
  )
  await expect.element(page.getByTestId("tab").first()).toBeVisible()
  return {
    ...server,
    groups: () => server.tabGroups("/p").map(({ name, keys }) => [name, ...keys]),
  }
}

const groupName = (name = "Checkout") => page.getByRole("button", { name, exact: true })
const tab = (name: string) => page.getByRole("tab", { name: new RegExp(name) })
const pick = async (name: string) => page.getByRole("menuitem", { name, exact: true }).click()

test("a group made from a tab's menu is named right away, then takes another tab", async () => {
  const server = await setup({ alpha: "idle", beta: "idle" })
  await tab("alpha").click({ button: "right" })
  await pick("New group with this tab")
  await expect.element(page.getByRole("textbox", { name: "Group name" })).toHaveFocus()
  await userEvent.keyboard("Checkout{Enter}")
  await expect.element(groupName()).toHaveFocus()
  await expect.element(groupName()).toHaveAttribute("aria-expanded", "true")
  expect(groupName().element().matches(":focus-visible")).toBe(false)

  await tab("beta").click({ button: "right" })
  await pick("Checkout")

  await vi.waitFor(() => expect(server.groups()).toEqual([["Checkout", "alpha", "beta"]]))
})

test("Escape leaves the name of a group as it was", async () => {
  const server = await setup({ alpha: "idle" }, ["alpha"])
  await groupName().click({ button: "right" })
  await pick("Rename")
  await expect.element(page.getByRole("textbox", { name: "Group name" })).toHaveFocus()
  await userEvent.keyboard("Other{Escape}")

  await expect.element(groupName()).toBeVisible()
  expect(server.groups()).toEqual([["Checkout", "alpha"]])
  expect(server.callsOf("tab.changeGroup")).toBe(0)
})

test("a tab of a folded group opens from its icon, and the group stays folded", async () => {
  const server = await setup({ alpha: "idle", beta: "idle", gamma: "idle" }, ["alpha", "beta"])
  await groupName().click()
  await expect.element(groupName()).toHaveAttribute("aria-expanded", "false")
  await expect.element(tab("gamma")).toHaveAttribute("aria-selected", "true")

  await tab("alpha").click()

  await expect.element(tab("alpha")).toHaveAttribute("aria-selected", "true")
  expect(server.tabGroups("/p")[0]?.folded).toBe(true)
})

test("a middle click closes a tab of a folded group", async () => {
  const server = await setup({ alpha: "idle", beta: "idle" }, ["alpha", "beta"])
  await groupName().click()
  await expect.element(groupName()).toHaveAttribute("aria-expanded", "false")

  await tab("alpha").click({ button: "middle" })

  await vi.waitFor(() => expect(server.tabOrder("/p")).toEqual(["beta"]))
})

test("closing a group asks once for all its tabs, and Cancel keeps them", async () => {
  const server = await setup({ alpha: "working", beta: "waiting", gamma: "idle", other: "idle" }, [
    "alpha",
    "beta",
    "gamma",
  ])
  await groupName().click({ button: "right" })
  await pick("Close group")
  const dialog = page.getByRole("dialog", { name: "Close “Checkout” and stop 2 agents?" })
  await expect.element(dialog).toBeVisible()
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect.element(dialog).not.toBeInTheDocument()
  expect(server.tabOrder("/p")).toEqual(["alpha", "beta", "gamma", "other"])

  await groupName().click({ button: "right" })
  await pick("Close group")
  await page.getByRole("button", { name: "Stop and close" }).click()

  await vi.waitFor(() => expect(server.tabOrder("/p")).toEqual(["other"]))
  await expect.element(groupName()).not.toBeInTheDocument()
})

test("a group with a session not loaded yet stays open", async () => {
  const server = await setup({ alpha: "working", beta: "idle" }, ["alpha", "beta"], ["alpha"])
  await groupName().click({ button: "right" })
  await pick("Close group")

  await expect.element(page.getByRole("menu")).not.toBeInTheDocument()
  expect(server.callsOf("tab.close")).toBe(0)
  expect(server.tabOrder("/p")).toEqual(["alpha", "beta"])
})

const drag = async (from: Element, to: Element, past: number) => {
  const start = from.getBoundingClientRect()
  const end = to.getBoundingClientRect()
  const pointer = (target: EventTarget, type: string, clientX: number) =>
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX }),
    )
  pointer(from, "pointerdown", start.left)
  pointer(window, "pointermove", end.left + past)
  pointer(window, "pointerup", end.left + past)
}

test("a tab dragged beside a group's tab joins the group, and dragged before its name leaves it", async () => {
  const server = await setup({ alpha: "idle", beta: "idle", gamma: "idle" }, ["alpha", "beta"])
  await drag(tab("gamma").element(), tab("beta").element(), 0)
  await vi.waitFor(() => expect(server.groups()).toEqual([["Checkout", "alpha", "gamma", "beta"]]))

  await expect.poll(() => document.querySelector("[data-reorder]")).toBeNull()
  await drag(tab("beta").element(), groupName().element(), -200)
  await vi.waitFor(() => expect(server.groups()).toEqual([["Checkout", "alpha", "gamma"]]))
  expect(server.tabOrder("/p")).toEqual(["beta", "alpha", "gamma"])
})

test("a group's line follows its name while a tab dragged from before it lands in it", async () => {
  const server = await setup({ alpha: "idle", beta: "idle", gamma: "idle" }, ["beta"])
  const name = groupName().element()
  const frame = name.closest<HTMLElement>('[data-testid="tab-group"]')!
  const lineStart = () =>
    frame.getBoundingClientRect().left + parseFloat(getComputedStyle(frame, "::after").left)
  const from = tab("alpha").element()
  const start = from.getBoundingClientRect().left
  const pointer = (target: EventTarget, type: string, clientX: number) =>
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX }),
    )
  pointer(from, "pointerdown", start)
  pointer(window, "pointermove", start + name.getBoundingClientRect().width + 10)

  await expect.poll(() => name.getBoundingClientRect().left).toBeCloseTo(start, 0)
  await expect.poll(lineStart).toBeCloseTo(start, 0)

  pointer(window, "pointerup", start + name.getBoundingClientRect().width + 10)
  await vi.waitFor(() => expect(server.groups()).toEqual([["Checkout", "alpha", "beta"]]))
  await expect.poll(() => frame.hasAttribute("data-line-moves")).toBe(false)
  expect(lineStart()).toBeCloseTo(frame.getBoundingClientRect().left, 0)
})

test("a group dragged by its name moves with its tabs, and does not fold", async () => {
  const server = await setup({ alpha: "idle", beta: "idle", gamma: "idle" }, ["beta", "gamma"])
  await drag(groupName().element(), tab("alpha").element(), -200)

  await vi.waitFor(() => expect(server.tabOrder("/p")).toEqual(["beta", "gamma", "alpha"]))
  expect(server.tabGroups("/p")[0]?.folded).toBe(false)
})

test("a group change the server refuses is undone", async () => {
  const server = await setup({ alpha: "idle", beta: "idle" }, ["alpha"])
  const change = server.holdNextCall("tab.changeGroup")
  await groupName().click()
  await expect.element(groupName()).toHaveAttribute("aria-expanded", "false")

  change.fail()

  await expect.element(groupName()).toHaveAttribute("aria-expanded", "true")
})

const selectWith = (name: string, modifiers: ReadonlyArray<"Shift" | "ControlOrMeta">) =>
  tab(name).click({ modifiers: [...modifiers] })

test("tabs selected with Shift and ⌘ become one group in one call, and the shown tab stays", async () => {
  const server = await setup({ alpha: "idle", beta: "idle", gamma: "idle", delta: "idle" })
  await tab("alpha").click()
  await selectWith("beta", ["Shift"])
  await selectWith("delta", ["ControlOrMeta"])
  await expect.element(tab("alpha")).toHaveAttribute("aria-selected", "true")

  await tab("beta").click({ button: "right" })
  await pick("New group with 3 tabs")
  await expect.element(page.getByRole("textbox", { name: "Group name" })).toHaveFocus()
  await userEvent.keyboard("Epic{Enter}")

  await vi.waitFor(() => expect(server.groups()).toEqual([["Epic", "alpha", "beta", "delta"]]))
  expect(server.callsOf("tab.createGroup")).toBe(1)
})

test("Shift with an arrow key extends the selection, and Escape ends it", async () => {
  await setup({ alpha: "idle", beta: "idle", gamma: "idle" })
  await tab("alpha").click()
  await userEvent.keyboard("{Shift>}{ArrowRight}{ArrowRight}{/Shift}")
  await expect.element(tab("gamma")).toHaveFocus()
  await expect.element(tab("alpha")).toHaveAttribute("aria-selected", "true")
  await tab("beta").click({ button: "right" })
  await expect.element(page.getByRole("menuitem", { name: "Close 3 tabs" })).toBeVisible()
  await userEvent.keyboard("{Escape}")
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument()

  await userEvent.keyboard("{Escape}")
  await tab("beta").click({ button: "right" })
  await expect
    .element(page.getByRole("menuitem", { name: "New group with this tab" }))
    .toBeVisible()
})

test("a right click outside the selection ends it, and so does going to another tab and back", async () => {
  await setup({ alpha: "idle", beta: "idle", gamma: "idle" })
  const selected = () => document.querySelectorAll("[data-in-selection]").length
  await tab("alpha").click()
  await selectWith("beta", ["Shift"])
  await expect.poll(selected).toBe(2)
  await tab("gamma").click({ button: "right" })
  await expect
    .element(page.getByRole("menuitem", { name: "New group with this tab" }))
    .toBeVisible()
  expect(selected()).toBe(0)
  await userEvent.keyboard("{Escape}")
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument()

  await selectWith("beta", ["Shift"])
  await expect.poll(selected).toBe(2)
  await tab("gamma").click()
  await expect.element(tab("gamma")).toHaveAttribute("aria-selected", "true")
  await tab("alpha").click()
  await expect.element(tab("alpha")).toHaveAttribute("aria-selected", "true")
  expect(selected()).toBe(0)
})

test("closing the selected tabs asks once, and Cancel keeps the tabs and the selection", async () => {
  const server = await setup({ alpha: "working", beta: "waiting", gamma: "idle", other: "idle" })
  await tab("alpha").click()
  await selectWith("gamma", ["Shift"])
  await tab("beta").click({ button: "right" })
  await pick("Close 3 tabs")
  const dialog = page.getByRole("dialog", { name: "Close 3 tabs and stop 2 agents?" })
  await expect.element(dialog).toBeVisible()
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect.element(dialog).not.toBeInTheDocument()
  expect(server.tabOrder("/p")).toEqual(["alpha", "beta", "gamma", "other"])

  await tab("beta").click({ button: "right" })
  await pick("Close 3 tabs")
  await page.getByRole("button", { name: "Stop and close" }).click()

  await vi.waitFor(() => expect(server.tabOrder("/p")).toEqual(["other"]))
})

test("Close other tabs keeps every selected tab", async () => {
  const server = await setup({ alpha: "idle", beta: "idle", gamma: "idle", delta: "idle" })
  await tab("alpha").click()
  await selectWith("gamma", ["ControlOrMeta"])
  await tab("alpha").click({ button: "right" })
  await pick("Close other tabs")

  await vi.waitFor(() => expect(server.tabOrder("/p")).toEqual(["alpha", "gamma"]))
})

test("the selected tabs are archived from one confirmation, one after the other, the shown one last", async () => {
  const server = await setup({ alpha: "idle", beta: "idle", gamma: "idle", other: "idle" })
  await tab("alpha").click()
  await selectWith("gamma", ["Shift"])
  const first = server.holdNextCall("session.archive")
  await tab("alpha").click({ button: "right" })
  await pick("Archive 3 sessions")
  await page.getByRole("button", { name: "Archive all" }).click()
  await vi.waitFor(() => expect(server.callsOf("session.archive")).toBe(1))
  await expect.element(tab("alpha")).toHaveAttribute("aria-selected", "true")
  first.release()

  const archived = () =>
    [...server.sessions.values()].filter((each) => each.archivedAt !== null).map(({ id }) => id)
  await vi.waitFor(() => expect(archived().toSorted()).toEqual(["alpha", "beta", "gamma"]))
})
