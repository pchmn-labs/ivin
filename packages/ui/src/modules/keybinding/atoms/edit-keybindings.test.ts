import { Cause } from "effect"
import { AsyncResult } from "effect/reactivity"
import { expect, test, vi } from "vitest"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { editKeybindingsOf } from "./edit-keybindings.ts"
import { commandRowsOf, userKeybindingsLoadedAtom } from "./keybindings.ts"

const setup = async () => {
  const { registry, server } = makeTestRegistry()
  registry.mount(commandRowsOf(true))
  registry.mount(userKeybindingsLoadedAtom)
  registry.mount(editKeybindingsOf("sidebar.toggle"))
  await vi.waitFor(() => expect(registry.get(userKeybindingsLoadedAtom)).toBe(true))
  return { registry, server }
}
const toggleKeys = (registry: ReturnType<typeof makeTestRegistry>["registry"]) =>
  registry
    .get(commandRowsOf(true))
    .find((row) => row.command.id === "sidebar.toggle")!
    .keys.map((k) => k.key)

test("an edit is written to the file, and the row shows the file's new keys", async () => {
  const { registry } = await setup()
  registry.set(editKeybindingsOf("sidebar.toggle"), [
    { _tag: "add", keybinding: { key: "mod+\\", command: "-sidebar.toggle", when: null } },
    { _tag: "add", keybinding: { key: "mod+b", command: "sidebar.toggle", when: null } },
  ])
  await vi.waitFor(() => expect(toggleKeys(registry)).toEqual(["mod+b"]))
})

test("a file the app cannot read refuses the edit with its typed error", async () => {
  const { registry, server } = await setup()
  server.setUserKeybindings({ keybindings: [], problem: { reason: "notJson", entry: null } })
  registry.set(editKeybindingsOf("sidebar.toggle"), [
    { _tag: "add", keybinding: { key: "mod+b", command: "sidebar.toggle", when: null } },
  ])
  await vi.waitFor(() => {
    const result = registry.get(editKeybindingsOf("sidebar.toggle"))
    expect(AsyncResult.isFailure(result)).toBe(true)
    if (!AsyncResult.isFailure(result)) return
    expect(Cause.squash(result.cause)).toMatchObject({ _tag: "KeybindingsFileInvalid" })
  })
  expect(toggleKeys(registry)).toEqual(["mod+\\"])
})
