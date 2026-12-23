import { expect, test, vi } from "vitest"
import { composeFakeServer, makeFakeClock } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeTabSlice } from "../../../core/fake-server/tab.ts"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { archiveSessionAtom } from "./archive-session.ts"
import { deleteSessionAtom } from "./delete-session.ts"
import { parentSessionOf } from "./parent-session.ts"
import { restoreSessionAtom } from "./restore-session.ts"

const project = "/p"
const target = { projectPath: project, sessionId: "parent" }

const setup = async () => {
  const clock = makeFakeClock()
  const projectSlice = fakeProjectSlice({ clock })
  const session = fakeSessionSlice({ clock, onArchive: () => {}, onDelete: () => {} })
  const tab = fakeTabSlice({ sessions: session.sessions, hasProject: projectSlice.hasProject })
  const { registry, server } = makeTestRegistry(composeFakeServer(projectSlice, session, tab))
  server.openProject(project)
  const add = (id: string, parentSessionId: string | null) =>
    server.sessions.set(
      id,
      makeTestSession({ id, title: id, projectPath: project, parentSessionId }),
    )
  add("parent", null)
  add("child", "parent")
  registry.mount(archiveSessionAtom)
  registry.mount(restoreSessionAtom)
  registry.mount(deleteSessionAtom)
  const seen: Array<string> = []
  registry.subscribe(
    parentSessionOf("child"),
    (parent) =>
      void seen.push(parent === undefined ? "none" : parent.archivedAt ? "archived" : "open"),
  )
  await vi.waitFor(() => expect(seen.at(-1)).toBe("open"))
  seen.length = 0
  return { registry, seen }
}

test("a parent stays known while it is archived, once archived and once restored", async () => {
  const { registry, seen } = await setup()

  registry.set(archiveSessionAtom, target)
  await vi.waitFor(() => expect(seen.at(-1)).toBe("archived"))
  registry.set(restoreSessionAtom, target)
  await vi.waitFor(() => expect(seen.at(-1)).toBe("open"))

  expect(seen).not.toContain("none")
})

test("a deleted parent is no longer known, whether it was archived or not", async () => {
  const open = await setup()
  open.registry.set(deleteSessionAtom, target)
  await vi.waitFor(() => expect(open.seen.at(-1)).toBe("none"))

  const archived = await setup()
  archived.registry.set(archiveSessionAtom, target)
  await vi.waitFor(() => expect(archived.seen.at(-1)).toBe("archived"))
  archived.registry.set(deleteSessionAtom, target)
  await vi.waitFor(() => expect(archived.seen.at(-1)).toBe("none"))
})
