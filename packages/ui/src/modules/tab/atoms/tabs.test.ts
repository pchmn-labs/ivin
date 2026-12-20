import { tabKey } from "@ivin/contracts/tab"
import { AsyncResult } from "effect/reactivity"
import { expect, test, vi } from "vitest"
import { composeFakeServer, makeFakeClock } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeTabSlice } from "../../../core/fake-server/tab.ts"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { openProjectAtom } from "../../project/atoms/open-project.ts"
import { createSessionAtom } from "../../session/atoms/create-session.ts"
import { fileEditOf, unsavedPathsOf } from "../../file/atoms/file-edit.ts"
import { noEdit } from "../../file/rules/file-edit.ts"
import { closeTabAtom } from "./close-tab.ts"
import { tabsOf } from "./list-tabs.ts"
import { openTabAtom } from "./open-tab.ts"
import { reorderTabsAtom } from "./reorder-tabs.ts"

const project = "/project"

const makeTabRegistry = () => {
  const clock = makeFakeClock()
  const projectSlice = fakeProjectSlice({ project, clock })
  const session = fakeSessionSlice({ clock })
  const tab = fakeTabSlice({
    sessions: session.sessions,
    saveSession: session.saveSession,
    hasProject: projectSlice.hasProject,
  })
  return makeTestRegistry(composeFakeServer(projectSlice, session, tab))
}

const setup = async () => {
  const { registry, server } = makeTabRegistry()
  const tabs = tabsOf(project).value
  registry.mount(tabs)
  registry.mount(createSessionAtom)
  registry.mount(openTabAtom)
  registry.mount(closeTabAtom)
  registry.mount(reorderTabsAtom)
  for (let n = 1; n <= 3; n++) {
    registry.set(createSessionAtom, { projectPath: project, model: "sonnet" })
    await vi.waitFor(() => expect(server.sessions.size).toBe(n))
    registry.set(openTabAtom, { sessionId: `session-${n}` })
    await vi.waitFor(() => expect(registry.get(tabs).tabs).toHaveLength(n))
  }
  const ids = () => registry.get(tabs).tabs.map(tabKey)
  return { registry, server, tabs, ids }
}

test("opening the tab of a new session selects it", async () => {
  const { registry, tabs, ids } = await setup()
  expect(ids()).toEqual(["session-1", "session-2", "session-3"])
  expect(registry.get(tabs).selectedSessionId).toBe("session-3")
})

test("opening a session that already has a tab selects it without a second tab", async () => {
  const { registry, tabs, ids } = await setup()
  registry.set(openTabAtom, { sessionId: "session-1" })
  await vi.waitFor(() => expect(registry.get(tabs).selectedSessionId).toBe("session-1"))
  expect(ids()).toEqual(["session-1", "session-2", "session-3"])
})

test("a closed tab leaves at once and stays gone once the server answers", async () => {
  const { registry, server, tabs, ids } = await setup()
  const close = server.holdNextCall("tab.close")

  registry.set(closeTabAtom, { projectPath: project, sessionId: "session-3" })
  expect(ids()).toEqual(["session-1", "session-2"])
  expect(registry.get(tabs).selectedSessionId).toBe("session-2")

  close.release()
  await vi.waitFor(() => expect(server.tabOrder(project)).toEqual(["session-1", "session-2"]))
  expect(ids()).toEqual(["session-1", "session-2"])
})

test("a tab whose close fails comes back at its place, still selected", async () => {
  const { registry, server, tabs, ids } = await setup()
  const close = server.holdNextCall("tab.close")

  registry.set(closeTabAtom, { projectPath: project, sessionId: "session-3" })
  expect(ids()).toEqual(["session-1", "session-2"])

  close.fail()
  await vi.waitFor(() => expect(ids()).toEqual(["session-1", "session-2", "session-3"]))
  expect(registry.get(tabs).selectedSessionId).toBe("session-3")
})

test("the answer to a first close does not bring back a tab closed after it", async () => {
  const { registry, server, ids } = await setup()
  const first = server.holdNextCall("tab.close")
  registry.set(closeTabAtom, { projectPath: project, sessionId: "session-1" })
  registry.set(closeTabAtom, { projectPath: project, sessionId: "session-2" })
  await vi.waitFor(() => expect(server.tabOrder(project)).toEqual(["session-1", "session-3"]))
  expect(ids()).toEqual(["session-3"])

  first.release()
  await vi.waitFor(() => expect(server.tabOrder(project)).toEqual(["session-3"]))
  expect(ids()).toEqual(["session-3"])
})

test("opening another tab while a close waits does not show the closed tab again", async () => {
  const { registry, server, tabs, ids } = await setup()
  const close = server.holdNextCall("tab.close")
  registry.set(closeTabAtom, { projectPath: project, sessionId: "session-3" })

  registry.set(openTabAtom, { sessionId: "session-1" })
  await vi.waitFor(() => expect(registry.get(tabs).selectedSessionId).toBe("session-1"))
  expect(ids()).toEqual(["session-1", "session-2"])

  close.release()
  await vi.waitFor(() => expect(server.tabOrder(project)).toEqual(["session-1", "session-2"]))
  expect(ids()).toEqual(["session-1", "session-2"])
})

test("a reorder shows at once and is kept once the server answers", async () => {
  const { registry, server, tabs, ids } = await setup()
  const reorder = server.holdNextReorder()

  registry.set(reorderTabsAtom, {
    projectPath: project,
    keys: ["session-3", "session-1", "session-2"],
  })
  await vi.waitFor(() => expect(ids()).toEqual(["session-3", "session-1", "session-2"]))
  expect(server.tabOrder(project)).toEqual(["session-1", "session-2", "session-3"])

  reorder.release()
  await vi.waitFor(() =>
    expect(server.tabOrder(project)).toEqual(["session-3", "session-1", "session-2"]),
  )
  expect(ids()).toEqual(["session-3", "session-1", "session-2"])
  expect(registry.get(tabs).selectedSessionId).toBe("session-3")
})

test("a reorder the server refuses is rolled back", async () => {
  const { registry, server, ids } = await setup()
  const reorder = server.holdNextReorder()

  registry.set(reorderTabsAtom, {
    projectPath: project,
    keys: ["session-3", "session-1", "session-2"],
  })
  await vi.waitFor(() => expect(ids()).toEqual(["session-3", "session-1", "session-2"]))
  reorder.fail()
  await vi.waitFor(() => expect(ids()).toEqual(["session-1", "session-2", "session-3"]))
})

const seeded = () => {
  const { registry, server } = makeTabRegistry()
  for (const id of ["s1", "s2"]) {
    server.sessions.set(id, makeTestSession({ id, projectPath: project, title: id }))
    server.openTab(id)
  }
  return { registry, server }
}

test("the tab list is not loaded until the server answers", async () => {
  const { registry, server } = seeded()
  const list = server.holdNextTabList()
  const tabs = tabsOf(project)
  registry.mount(tabs.value)
  await vi.waitFor(() => expect(server.callsOf("tab.list")).toBe(1))
  expect(registry.get(tabs.loaded)).toBe(false)

  list.release()
  await vi.waitFor(() => expect(registry.get(tabs.loaded)).toBe(true))
})

test("a reorder before the tab list loads changes nothing and keeps the load", async () => {
  const { registry, server } = seeded()
  const list = server.holdNextTabList()
  const tabs = tabsOf(project).value
  registry.mount(tabs)
  registry.mount(reorderTabsAtom)

  registry.set(reorderTabsAtom, { projectPath: project, keys: ["s2", "s1"] })
  await vi.waitFor(() => expect(AsyncResult.isSuccess(registry.get(reorderTabsAtom))).toBe(true))
  expect(server.callsOf("tab.reorder")).toBe(0)
  list.release()
  await vi.waitFor(() => expect(registry.get(tabs).tabs.map(tabKey)).toEqual(["s1", "s2"]))
})

test("opening the tab of another project's session selects that project", async () => {
  const { registry, server } = await setup()
  registry.mount(projectsAtom.value)
  registry.mount(openProjectAtom)
  registry.set(openProjectAtom, { path: "/other" })
  await vi.waitFor(() => expect(registry.get(projectsAtom.value).selectedPath).toBe("/other"))
  expect(server.sessions.get("session-1")?.projectPath).toBe(project)

  registry.set(openTabAtom, { sessionId: "session-1" })

  await vi.waitFor(() => expect(registry.get(projectsAtom.value).selectedPath).toBe(project))
  expect(registry.get(tabsOf(project).value).selectedSessionId).toBe("session-1")
})

test("closing two tabs at once drops the edits of the one that closed, not of the one that failed", async () => {
  const { registry, server, ids } = await setup()
  const folder = server.sessions.get("session-1")!.workingFolder
  for (const id of ["session-1", "session-2"]) {
    registry.set(fileEditOf(id, folder, "a.md"), {
      ...noEdit,
      base: { text: "a", version: "1" },
      draft: "b",
    })
  }
  const first = server.holdNextCall("tab.close")

  registry.set(closeTabAtom, {
    projectPath: project,
    sessionId: "session-1",
    discardEdits: true,
  })
  registry.set(closeTabAtom, {
    projectPath: project,
    sessionId: "session-2",
    discardEdits: true,
  })
  await vi.waitFor(() => expect(registry.get(unsavedPathsOf("session-2"))).toEqual([]))
  first.fail()

  await vi.waitFor(() => expect(ids()).toContain("session-1"))
  expect(registry.get(unsavedPathsOf("session-1"))).toEqual(["a.md"])
})

test("closing a tab drops the text of its files, but not an unsaved edit", async () => {
  const { registry, server } = await setup()
  const folder = server.sessions.get("session-1")!.workingFolder
  const read = fileEditOf("session-1", folder, "read.md")
  const edited = fileEditOf("session-1", folder, "edited.md")
  registry.set(read, { ...noEdit, base: { text: "a", version: "1" } })
  registry.set(edited, { ...noEdit, base: { text: "a", version: "1" }, draft: "b" })

  registry.set(closeTabAtom, { projectPath: project, sessionId: "session-1" })

  await vi.waitFor(() => expect(registry.get(read)).toBe(noEdit))
  expect(registry.get(edited).draft).toBe("b")
})
