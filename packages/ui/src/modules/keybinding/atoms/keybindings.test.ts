import { expect, test, vi } from "vitest"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { findCommand, resolveKeybindings } from "../rules/resolve-keybindings.ts"
import { normalizeKey } from "../rules/key.ts"
import { coreKeybindings, keybindingsFileProblemAtom, keybindingsOf } from "./keybindings.ts"

const mac = { mac: true }

test("the user's file changes the keybindings while the app runs, and its problem is kept apart", async () => {
  const { server, registry } = makeTestRegistry()
  const commandOn = (key: string) =>
    findCommand(registry.get(keybindingsOf(true)), normalizeKey(key, mac)!, [])
  registry.mount(keybindingsOf(true))
  registry.mount(keybindingsFileProblemAtom)
  await vi.waitFor(() => expect(commandOn("mod+\\")).toBe("sidebar.toggle"))

  const moved = [
    { key: "mod+b", command: "sidebar.toggle", when: null },
    { key: "mod+\\", command: "-sidebar.toggle", when: null },
  ]
  server.setUserKeybindings({ keybindings: moved, problem: null })
  await vi.waitFor(() => expect(commandOn("mod+b")).toBe("sidebar.toggle"))
  expect(commandOn("mod+\\")).toBeNull()

  server.setUserKeybindings({ keybindings: moved, problem: { reason: "notJson", entry: null } })
  await vi.waitFor(() =>
    expect(registry.get(keybindingsFileProblemAtom)).toEqual({ reason: "notJson", entry: null }),
  )
  expect(commandOn("mod+b")).toBe("sidebar.toggle")
})

const defaultCommandOn = (written: string, mac: boolean) => {
  const platform = { mac }
  const { keybindings } = resolveKeybindings({ defaults: coreKeybindings, user: [], platform })
  return findCommand(keybindings, normalizeKey(written, platform)!, [])
}

test("on a Mac, mod+[ goes back in the session history and ctrl+mod+[ to the previous project", () => {
  expect(defaultCommandOn("mod+[", true)).toBe("session.back")
  expect(defaultCommandOn("mod+]", true)).toBe("session.forward")
  expect(defaultCommandOn("ctrl+mod+[", true)).toBe("project.previous")
})

test("where mod is Ctrl, ctrl+[ keeps switching projects", () => {
  expect(defaultCommandOn("ctrl+[", false)).toBe("project.previous")
  expect(defaultCommandOn("ctrl+]", false)).toBe("project.next")
})

test("ctrl+arrows move the caret where mod is Ctrl, and ctrl+pageup/pagedown switch the files card's tabs", () => {
  expect(defaultCommandOn("ctrl+arrowleft", false)).toBeNull()
  expect(defaultCommandOn("ctrl+arrowright", false)).toBeNull()
  expect(defaultCommandOn("ctrl+pageup", false)).toBe("tab.previousCardTab")
  expect(defaultCommandOn("ctrl+pagedown", false)).toBe("tab.nextCardTab")
  expect(defaultCommandOn("ctrl+mod+arrowleft", true)).toBe("tab.previousCardTab")
  expect(defaultCommandOn("ctrl+pageup", true)).toBeNull()
})
