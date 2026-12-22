import type { MiniApp } from "@ivin/contracts/mini-app"
import { AsyncResult } from "effect/reactivity"
import { expect, test, vi } from "vitest"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeMiniAppSlice } from "../../../core/fake-server/mini-app.ts"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { runKey } from "../rules/run-key.ts"
import { attachedRunOf } from "./attach-mini-app.ts"
import { miniAppOutputOf } from "./mini-app-output.ts"

const app: MiniApp = {
  id: "/p/.ivin/apps/pods",
  scope: "project",
  projectPath: "/p",
  name: "Pods",
  description: "",
  icon: "pods",
  display: "page",
  accent: null,
  permissions: [],
  methods: [],
  commands: [],
  hasEdit: true,
  trust: "trusted",
  permissionsChanged: false,
  hash: "h1",
  runs: [
    { folder: "/p", projectPath: null, sessionId: null, state: { _tag: "running", port: 4100 } },
  ],
}

test("a mini-app's run is held while its atom is read and let go when no one reads it", async () => {
  const { registry, server } = makeTestRegistry(composeFakeServer(fakeMiniAppSlice()))
  server.miniApps.set({ apps: [app], invalid: [] })
  const key = runKey(app.id, undefined)

  const release = registry.mount(attachedRunOf(key))
  await vi.waitFor(() => expect(server.miniApps.held.get(key)).toBe(1))
  await vi.waitFor(() => {
    const result = registry.get(attachedRunOf(key))
    expect(AsyncResult.isSuccess(result) && result.value.state).toEqual({
      _tag: "running",
      port: 4100,
    })
  })

  release()
  await vi.waitFor(() => expect(server.miniApps.held.get(key)).toBe(0))
})

test("a run holds nothing while the key is empty", async () => {
  const { registry, server } = makeTestRegistry(composeFakeServer(fakeMiniAppSlice()))
  server.miniApps.set({ apps: [app], invalid: [] })

  registry.mount(attachedRunOf(""))
  await new Promise((resolve) => setTimeout(resolve, 20))

  expect(server.miniApps.held.size).toBe(0)
})

test("the output is rebuilt from a reset and grows with each chunk", async () => {
  const { registry, server } = makeTestRegistry(composeFakeServer(fakeMiniAppSlice()))
  server.miniApps.set({ apps: [app], invalid: [] })
  server.miniApps.output(app.id, "building\n")
  const key = runKey(app.id, undefined)
  registry.mount(miniAppOutputOf(key))
  const output = () => {
    const result = registry.get(miniAppOutputOf(key))
    return AsyncResult.isSuccess(result) ? result.value : null
  }
  await vi.waitFor(() => expect(output()).toBe("building\n"))

  server.miniApps.output(app.id, "listening\n")

  await vi.waitFor(() => expect(output()).toBe("building\nlistening\n"))
})

test("the attached run follows a stop and a later start without ending", async () => {
  const { registry, server } = makeTestRegistry(composeFakeServer(fakeMiniAppSlice()))
  server.miniApps.set({ apps: [app], invalid: [] })
  const key = runKey(app.id, undefined)
  registry.mount(attachedRunOf(key))
  const tag = () => {
    const result = registry.get(attachedRunOf(key))
    return AsyncResult.isSuccess(result) ? result.value.state._tag : null
  }
  await vi.waitFor(() => expect(tag()).toBe("running"))

  server.miniApps.set({ apps: [{ ...app, runs: [] }], invalid: [] })
  await vi.waitFor(() => expect(tag()).toBe("stopped"))

  server.miniApps.set({ apps: [app], invalid: [] })
  await vi.waitFor(() => expect(tag()).toBe("running"))
  expect(server.miniApps.held.get(key)).toBe(1)
})
