import { tabKey } from "@ivin/contracts/tab"
import { expect, test, vi } from "vitest"
import { AsyncResult } from "effect/reactivity"
import { composeFakeServer, makeFakeClock } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeTabSlice } from "../../../core/fake-server/tab.ts"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { fileEditOf, unsavedPathsOf } from "../../file/atoms/file-edit.ts"
import { noEdit } from "../../file/rules/file-edit.ts"
import { tabsOf } from "../../tab/atoms/list-tabs.ts"
import { archiveSessionAtom } from "./archive-session.ts"
import { deleteSessionAtom } from "./delete-session.ts"
import { archivedSessionsOf } from "./list-archived-sessions.ts"
import { sessionsOf } from "./list-sessions.ts"
import { restoreSessionAtom } from "./restore-session.ts"
import { sessionActionFailureOf } from "./session-action-failure.ts"

const project = "/p"

const setup = async () => {
  const clock = makeFakeClock()
  let tab!: ReturnType<typeof fakeTabSlice>
  const projectSlice = fakeProjectSlice({ clock })
  const session = fakeSessionSlice({
    clock,
    onArchive: (archived) => void tab.removeTab(archived),
    onDelete: (deleted) => void tab.removeTab(deleted),
  })
  tab = fakeTabSlice({ sessions: session.sessions, hasProject: projectSlice.hasProject })
  const { registry, server } = makeTestRegistry(composeFakeServer(projectSlice, session, tab))
  server.openProject(project)
  for (const id of ["s1", "s2"]) {
    server.sessions.set(id, makeTestSession({ id, title: `Session ${id}`, projectPath: project }))
    server.openTab(id)
  }
  const sessions = sessionsOf(project)
  const tabs = tabsOf(project)
  const archived = archivedSessionsOf(project)
  registry.mount(sessions.ids)
  registry.mount(tabs.value)
  registry.mount(archived)
  registry.mount(archiveSessionAtom)
  registry.mount(restoreSessionAtom)
  registry.mount(deleteSessionAtom)
  await vi.waitFor(() => expect(registry.get(sessions.ids)).toHaveLength(2))
  await vi.waitFor(() => expect(registry.get(tabs.value).tabs).toHaveLength(2))
  const archivedIds = () =>
    AsyncResult.getOrElse(registry.get(archived), () => []).map((session) => session.id)
  const tabIds = () => registry.get(tabs.value).tabs.map(tabKey)
  return { registry, server, sessions, archivedIds, tabIds }
}

test("archiving a session closes its tab and moves it from the session list to the archived list", async () => {
  const { registry, sessions, archivedIds, tabIds } = await setup()

  registry.set(archiveSessionAtom, { projectPath: project, sessionId: "s1" })

  await vi.waitFor(() => expect(registry.get(sessions.ids)).toEqual(["s2"]))
  await vi.waitFor(() => expect(tabIds()).toEqual(["s2"]))
  await vi.waitFor(() => expect(archivedIds()).toEqual(["s1"]))
})

test("an archived session leaves the session list and the tabs before the server answers", async () => {
  const { registry, server, sessions, archivedIds, tabIds } = await setup()
  const archive = server.holdNextCall("session.archive")

  registry.set(archiveSessionAtom, { projectPath: project, sessionId: "s1" })
  expect(registry.get(sessions.ids)).toEqual(["s2"])
  expect(tabIds()).toEqual(["s2"])

  archive.release()
  await vi.waitFor(() => expect(archivedIds()).toEqual(["s1"]))
  expect(registry.get(sessions.ids)).toEqual(["s2"])
  expect(tabIds()).toEqual(["s2"])
})

test("a session whose agent stops while it is archived stays off the session list", async () => {
  const { registry, server, sessions, archivedIds } = await setup()
  server.setStatus("s1", "working")
  const archive = server.holdNextCall("session.archive")

  registry.set(archiveSessionAtom, { projectPath: project, sessionId: "s1" })
  server.setStatus("s1", "idle")
  server.setStatus("s2", "waiting")
  await vi.waitFor(() => expect(registry.get(sessions.item("s2"))?.status).toBe("waiting"))
  expect(registry.get(sessions.ids)).toEqual(["s2"])

  archive.release()
  await vi.waitFor(() => expect(archivedIds()).toEqual(["s1"]))
  expect(registry.get(sessions.ids)).toEqual(["s2"])
})

test("restoring an archived session lists it again and takes it off the archived list", async () => {
  const { registry, sessions, archivedIds } = await setup()
  registry.set(archiveSessionAtom, { projectPath: project, sessionId: "s1" })
  await vi.waitFor(() => expect(archivedIds()).toEqual(["s1"]))

  registry.set(restoreSessionAtom, { projectPath: project, sessionId: "s1" })

  await vi.waitFor(() => expect(archivedIds()).toEqual([]))
  await vi.waitFor(() => expect([...registry.get(sessions.ids)].sort()).toEqual(["s1", "s2"]))
})

test("deleting a session takes it off the session list, the tabs and the archived list", async () => {
  const { registry, server, sessions, archivedIds, tabIds } = await setup()
  registry.set(archiveSessionAtom, { projectPath: project, sessionId: "s2" })
  await vi.waitFor(() => expect(archivedIds()).toEqual(["s2"]))

  registry.set(deleteSessionAtom, { projectPath: project, sessionId: "s1" })
  registry.set(deleteSessionAtom, { projectPath: project, sessionId: "s2" })

  await vi.waitFor(() => expect(registry.get(sessions.ids)).toEqual([]))
  await vi.waitFor(() => expect(tabIds()).toEqual([]))
  await vi.waitFor(() => expect(archivedIds()).toEqual([]))
  expect(server.sessions.size).toBe(0)
})

test("a failed archive keeps the session and its tab, and says why next to the session", async () => {
  const { registry, server, sessions, tabIds } = await setup()
  server.failNextCall("session.archive")

  registry.set(archiveSessionAtom, { projectPath: project, sessionId: "s1" })

  await vi.waitFor(() =>
    expect(registry.get(sessionActionFailureOf("s1"))).toEqual(expect.any(String)),
  )
  expect([...registry.get(sessions.ids)].sort()).toEqual(["s1", "s2"])
  expect(tabIds()).toEqual(["s1", "s2"])
})

test("a failed delete keeps the session and says why, until the next try succeeds", async () => {
  const { registry, server, sessions } = await setup()
  server.failNextCall("session.delete")

  registry.set(deleteSessionAtom, { projectPath: project, sessionId: "s1" })
  await vi.waitFor(() =>
    expect(registry.get(sessionActionFailureOf("s1"))).toEqual(expect.any(String)),
  )
  expect(registry.get(sessions.ids)).toContain("s1")

  registry.set(deleteSessionAtom, { projectPath: project, sessionId: "s1" })
  await vi.waitFor(() => expect(registry.get(sessions.ids)).toEqual(["s2"]))
  expect(registry.get(sessionActionFailureOf("s1"))).toBeNull()
})

const typeInto = (registry: Registry, sessionId: string, path: string) =>
  registry.set(fileEditOf(sessionId, folderOf(sessionId), path), {
    ...noEdit,
    base: { text: "a", version: "1" },
    draft: "b",
  })

const folderOf = (sessionId: string) =>
  makeTestSession({ id: sessionId, title: "", projectPath: project }).workingFolder

type Registry = Awaited<ReturnType<typeof setup>>["registry"]

test("an archived session loses its unsaved edits, and a restore does not bring them back", async () => {
  const { registry, archivedIds } = await setup()
  typeInto(registry, "s1", "README.md")
  typeInto(registry, "s2", "other.md")

  registry.set(archiveSessionAtom, { projectPath: project, sessionId: "s1" })
  await vi.waitFor(() => expect(archivedIds()).toEqual(["s1"]))
  registry.set(restoreSessionAtom, { projectPath: project, sessionId: "s1" })
  await vi.waitFor(() => expect(archivedIds()).toEqual([]))

  expect(registry.get(unsavedPathsOf("s1"))).toEqual([])
  expect(registry.get(unsavedPathsOf("s2"))).toEqual(["other.md"])
})

test("a failed archive or delete keeps the session's unsaved edits", async () => {
  const { registry, server } = await setup()
  typeInto(registry, "s1", "README.md")

  server.failNextCall("session.archive")
  registry.set(archiveSessionAtom, { projectPath: project, sessionId: "s1" })
  await vi.waitFor(() =>
    expect(registry.get(sessionActionFailureOf("s1"))).toEqual(expect.any(String)),
  )
  server.failNextCall("session.delete")
  registry.set(deleteSessionAtom, { projectPath: project, sessionId: "s1" })
  await vi.waitFor(() =>
    expect(registry.get(sessionActionFailureOf("s1"))).toEqual(expect.any(String)),
  )

  expect(registry.get(unsavedPathsOf("s1"))).toEqual(["README.md"])
})

test("a deleted session loses its unsaved edits", async () => {
  const { registry, sessions } = await setup()
  typeInto(registry, "s1", "README.md")

  registry.set(deleteSessionAtom, { projectPath: project, sessionId: "s1" })
  await vi.waitFor(() => expect(registry.get(sessions.ids)).toEqual(["s2"]))

  expect(registry.get(unsavedPathsOf("s1"))).toEqual([])
})
