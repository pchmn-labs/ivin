import type { Keybinding } from "@ivin/contracts/keybinding"
import { expect, test } from "vitest"
import type { Command } from "../../command/rules/command.ts"
import {
  areaName,
  commandRows,
  editFailureMessage,
  groupRows,
  heldLabel,
  holderOf,
  recordEdits,
  recordedKey,
  refusal,
  removeEdits,
  resetEdits,
} from "./keybindings-section.ts"

const mac = { mac: true }
const linux = { mac: false }
const command = (id: string, group: string, pluginId: string | null = null): Command => ({
  id,
  title: id,
  pluginId,
  group,
})
const commands = [
  command("composer.send", "Composer"),
  command("tab.new", "Tabs"),
  command("sidebar.toggle", "App"),
  command("tree.focusNext", "Files"),
  command("github.openPullRequest", "GitHub", "github"),
  command("settings.open", "App"),
]
const defaults: ReadonlyArray<Keybinding> = [
  { key: "enter", command: "composer.send", when: "composer" },
  { key: "mod+t", command: "tab.new", when: null },
  { key: "mod+\\", command: "sidebar.toggle", when: null },
  { key: "arrowdown", command: "tree.focusNext", when: "tree" },
]
const rows = (user: ReadonlyArray<Keybinding> = []) =>
  commandRows({ commands, defaults, user, platform: mac })
const row = (id: string, user: ReadonlyArray<Keybinding> = []) =>
  rows(user).find((r) => r.command.id === id)!
const pressed = (
  key: string,
  code: string,
  mods: Partial<Record<"meta" | "ctrl" | "alt" | "shift", boolean>> = {},
) => ({
  key,
  code,
  metaKey: mods.meta ?? false,
  ctrlKey: mods.ctrl ?? false,
  altKey: mods.alt ?? false,
  shiftKey: mods.shift ?? false,
})

test("every command is listed, with its default keys and the area of its defaults", () => {
  expect(row("composer.send")).toMatchObject({
    keys: [{ key: "enter", when: "composer", entry: null }],
    area: "composer",
    changed: false,
  })
  expect(row("settings.open")).toMatchObject({ keys: [], area: null, changed: false })
})

test("a user entry adds a key, a -command entry hides the default, and both mark the row changed", () => {
  const user = [
    { key: "enter", command: "-composer.send", when: "composer" },
    { key: "mod+enter", command: "composer.send", when: "composer" },
  ]
  expect(row("composer.send", user)).toMatchObject({
    keys: [{ key: "mod+enter", entry: user[1] }],
    changed: true,
  })
})

test("an entry for an unknown command shows on no row", () => {
  const all = rows([{ key: "mod+u", command: "gone.command", when: null }])
  expect(all.flatMap((r) => r.keys).some((k) => k.key === "mod+u")).toBe(false)
})

test("a sequence written by hand shows on its row, marked as a sequence", () => {
  expect(
    row("settings.open", [{ key: "mod+k mod+s", command: "settings.open", when: null }]).keys,
  ).toMatchObject([{ key: "mod+k mod+s", sequence: true }])
})

test("a pressed key is written as the file writes it, with mod for ⌘ on macOS and Ctrl elsewhere", () => {
  expect(recordedKey(pressed("j", "KeyJ", { meta: true, shift: true }), mac)).toBe("shift+mod+j")
  expect(recordedKey(pressed("j", "KeyJ", { ctrl: true }), linux)).toBe("mod+j")
  expect(recordedKey(pressed("∆", "KeyJ", { meta: true, alt: true }), mac)).toBe("alt+mod+j")
  expect(recordedKey(pressed("Escape", "Escape"), mac)).toBe("escape")
  expect(recordedKey(pressed("Meta", "MetaLeft", { meta: true }), mac)).toBeNull()
})

test("while recording, the held modifiers show alone until a key joins them", () => {
  expect(heldLabel(pressed("Shift", "ShiftLeft", { meta: true, shift: true }), mac)).toBe("⇧⌘")
  expect(heldLabel(pressed("j", "KeyJ", { meta: true, shift: true }), mac)).toBe("⇧⌘J")
  expect(heldLabel(pressed("Control", "ControlLeft", { ctrl: true }), linux)).toBe("Ctrl+")
})

test("a letter, digit or sign without ⌘, Ctrl or Alt is refused, except where nothing is typed", () => {
  expect(refusal("a", null, mac)).toBe("A alone would stop you typing it. Hold ⌘, ⌃ or ⌥ with it.")
  expect(refusal("shift+a", "composer", mac)).not.toBeNull()
  expect(refusal("space", null, linux)).toBe(
    "Space alone would stop you typing it. Hold Ctrl or Alt with it.",
  )
  expect(refusal("j", "tree", mac)).toBeNull()
  expect(refusal("mod+a", null, mac)).toBeNull()
  for (const key of ["escape", "f5", "arrowup", "enter"]) expect(refusal(key, null, mac)).toBeNull()
})

test("a key taken in the same area names its command; the same key elsewhere does not count", () => {
  expect(holderOf(rows(), "mod+t", null, "sidebar.toggle", mac)?.row.command.id).toBe("tab.new")
  expect(holderOf(rows(), "cmd+t", null, "sidebar.toggle", mac)?.row.command.id).toBe("tab.new")
  expect(holderOf(rows(), "mod+t", "composer", "composer.send", mac)).toBeNull()
  expect(holderOf(rows(), "mod+t", null, "tab.new", mac)).toBeNull()
})

test("changing a default key removes it with a -command entry and adds the new key in its area", () => {
  const send = row("composer.send")
  expect(recordEdits(send, send.keys[0]!, "mod+enter")).toEqual([
    { _tag: "add", keybinding: { key: "enter", command: "-composer.send", when: "composer" } },
    { _tag: "add", keybinding: { key: "mod+enter", command: "composer.send", when: "composer" } },
  ])
})

test("changing a key the user added edits its entry in place", () => {
  const entry = { key: "mod+b", command: "sidebar.toggle", when: null }
  const toggle = row("sidebar.toggle", [entry])
  expect(recordEdits(toggle, toggle.keys[1]!, "mod+j")).toEqual([
    {
      _tag: "replace",
      keybinding: entry,
      with: { key: "mod+j", command: "sidebar.toggle", when: null },
    },
  ])
})

test("an added key takes the area of the command's defaults, or everywhere with none", () => {
  expect(recordEdits(row("tree.focusNext"), null, "j")).toEqual([
    { _tag: "add", keybinding: { key: "j", command: "tree.focusNext", when: "tree" } },
  ])
  expect(recordEdits(row("settings.open"), null, "mod+,")).toEqual([
    { _tag: "add", keybinding: { key: "mod+,", command: "settings.open", when: null } },
  ])
})

test("replacing a taken key frees it from the other command first", () => {
  const all = rows()
  const toggle = all.find((r) => r.command.id === "sidebar.toggle")!
  const taken = holderOf(all, "mod+t", null, "sidebar.toggle", mac)
  expect(recordEdits(toggle, null, "mod+t", taken)).toEqual([
    { _tag: "add", keybinding: { key: "mod+t", command: "-tab.new", when: null } },
    { _tag: "add", keybinding: { key: "mod+t", command: "sidebar.toggle", when: null } },
  ])
})

test("removing a key deletes the user's entry, or hides a default one", () => {
  const entry = { key: "mod+b", command: "sidebar.toggle", when: null }
  const toggle = row("sidebar.toggle", [entry])
  expect(removeEdits(toggle, toggle.keys[1]!)).toEqual([{ _tag: "remove", keybinding: entry }])
  expect(removeEdits(toggle, toggle.keys[0]!)).toEqual([
    { _tag: "add", keybinding: { key: "mod+\\", command: "-sidebar.toggle", when: null } },
  ])
  expect(resetEdits(toggle)).toEqual([{ _tag: "reset", command: "sidebar.toggle" }])
})

test("groups follow the palette's order with App last of the core's, then the plugins", () => {
  expect(groupRows(rows(), "", mac).map(([group]) => group)).toEqual([
    "Composer",
    "Tabs",
    "Files",
    "App",
    "GitHub",
  ])
})

test("the search matches a command's title, id or key", () => {
  const found = (query: string) =>
    groupRows(rows(), query, mac).flatMap(([, list]) => list.map((r) => r.command.id))
  expect(found("TAB.")).toEqual(["tab.new"])
  expect(found("⌘T")).toEqual(["tab.new"])
  expect(found("arrowdown")).toEqual(["tree.focusNext"])
  expect(found("nothing like it")).toEqual([])
})

test("a failed write says what failed and what to do", () => {
  expect(areaName("tree")).toBe("In the file tree")
  expect(areaName(null)).toBeNull()
  expect(
    editFailureMessage({
      _tag: "KeybindingsFileInvalid",
      path: "~/.ivin/keybindings.json",
      reason: "notJson",
      entry: null,
    }),
  ).toBe("Not saved: ~/.ivin/keybindings.json is not valid JSON. Fix it, then try again.")
  expect(
    editFailureMessage({ _tag: "KeybindingsFileUnavailable", path: "x", action: "write" }),
  ).toBe(
    "Not saved: ivin could not write ~/.ivin/keybindings.json. Check that it and its folder are accessible to you, then try again.",
  )
  expect(editFailureMessage(new Error("lost"))).toBe("The keybinding was not saved.")
})
