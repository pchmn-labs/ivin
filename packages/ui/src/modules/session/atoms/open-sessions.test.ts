import { expect, test, vi } from "vitest"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeProjectSlice } from "../../../core/fake-server/project.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { openProjectAtom } from "../../project/atoms/open-project.ts"
import { createSessionAtom } from "./create-session.ts"
import { openSessionListsAtom, openSessionsAtom } from "./open-sessions.ts"

const makeSetup = (project: string) =>
  makeTestRegistry(composeFakeServer(fakeProjectSlice({ project }), fakeSessionSlice()))

test("the sessions of every open project are listed, project by project in their order", async () => {
  const { registry, server } = makeSetup("/a")
  registry.mount(openSessionsAtom)
  registry.mount(openProjectAtom)
  registry.mount(createSessionAtom)
  registry.set(openProjectAtom, { path: "/b" })
  for (const projectPath of ["/b", "/a", "/elsewhere"]) {
    registry.set(createSessionAtom, { projectPath, model: "sonnet" })
  }
  await vi.waitFor(() => expect(server.sessions.size).toBe(3))

  await vi.waitFor(() =>
    expect(registry.get(openSessionsAtom).map((s) => s.projectPath)).toEqual(["/a", "/b"]),
  )
  server.setStatus("session-1", "waiting")
  await vi.waitFor(() =>
    expect(registry.get(openSessionsAtom).find((s) => s.projectPath === "/b")?.status).toBe(
      "waiting",
    ),
  )
})

test("a project with no sessions is still marked loaded", async () => {
  const { registry } = makeSetup("/empty")
  registry.mount(openSessionsAtom)
  registry.mount(openProjectAtom)
  await vi.waitFor(() => expect(registry.get(openSessionListsAtom)[0]?.loaded).toBe(true))
  expect(registry.get(openSessionsAtom)).toEqual([])
})

test("a project with no sessions is marked loaded even when listing its sessions fails", async () => {
  const { registry, server } = makeSetup("/empty")
  server.failCalls("session.list")
  registry.mount(openSessionsAtom)
  registry.mount(openProjectAtom)
  await vi.waitFor(() => expect(registry.get(openSessionListsAtom)[0]?.loaded).toBe(true))
})
