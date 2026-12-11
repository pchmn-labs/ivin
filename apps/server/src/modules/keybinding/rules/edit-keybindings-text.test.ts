import { expect, test } from "vitest"
import { editKeybindingsText } from "./edit-keybindings-text.ts"

const toggle = { key: "mod+b", command: "sidebar.toggle", when: null }
const send = { key: "enter", command: "composer.send", when: "composer" }

const file = `// mine
[
  { "key": "mod+b", "command": "sidebar.toggle" }, // the sidebar
  /* keep */ { "key": "-enter", "command": "x" },
  { "key": "enter", "command": "-composer.send", "when": "composer" },
]
`

test("an added keybinding goes at the end, and the rest of the file stays as it was", () => {
  expect(editKeybindingsText(file, [{ _tag: "add", keybinding: send }])).toEqual({
    ok: true,
    text: `// mine
[
  { "key": "mod+b", "command": "sidebar.toggle" }, // the sidebar
  /* keep */ { "key": "-enter", "command": "x" },
  { "key": "enter", "command": "-composer.send", "when": "composer" },
  {
    "key": "enter",
    "command": "composer.send",
    "when": "composer"
  },
]
`,
  })
})

test("a missing or empty file becomes a list of the added keybinding", () => {
  const only = `[
  {
    "key": "mod+b",
    "command": "sidebar.toggle"
  }
]
`
  expect(editKeybindingsText(null, [{ _tag: "add", keybinding: toggle }])).toEqual({
    ok: true,
    text: only,
  })
  expect(editKeybindingsText(" \n", [{ _tag: "add", keybinding: toggle }])).toEqual({
    ok: true,
    text: only,
  })
})

test("a removed keybinding takes its entry out, and one already gone changes nothing", () => {
  const removed = editKeybindingsText(file, [{ _tag: "remove", keybinding: toggle }])
  expect(removed).toEqual({
    ok: true,
    text: file.replace(`  { "key": "mod+b", "command": "sidebar.toggle" }, // the sidebar\n`, ""),
  })
  expect(
    editKeybindingsText(file, [{ _tag: "remove", keybinding: { ...toggle, when: "tree" } }]),
  ).toEqual({ ok: true, text: file })
})

test("a replaced keybinding changes only the fields that differ, in place", () => {
  expect(
    editKeybindingsText(file, [
      { _tag: "replace", keybinding: toggle, with: { ...toggle, key: "mod+shift+b" } },
    ]),
  ).toEqual({ ok: true, text: file.replace(`"mod+b"`, `"mod+shift+b"`) })
})

test("replacing a keybinding the file no longer holds adds the new one", () => {
  const edited = editKeybindingsText(null, [
    { _tag: "replace", keybinding: toggle, with: { ...toggle, key: "mod+shift+b" } },
  ])
  expect(edited.ok && JSON.parse(edited.text)).toEqual([
    { key: "mod+shift+b", command: "sidebar.toggle" },
  ])
})

test("a reset removes every entry of the command, its removals included", () => {
  const text = `[
  { "key": "enter", "command": "-composer.send", "when": "composer" },
  { "key": "mod+b", "command": "sidebar.toggle" },
  { "key": "mod+enter", "command": "composer.send", "when": "composer" }
]`
  expect(editKeybindingsText(text, [{ _tag: "reset", command: "composer.send" }])).toEqual({
    ok: true,
    text: `[
  { "key": "mod+b", "command": "sidebar.toggle" }
]`,
  })
})

test("the edits apply in order on the file each one leaves", () => {
  const edited = editKeybindingsText(null, [
    { _tag: "add", keybinding: { key: "enter", command: "-composer.send", when: "composer" } },
    { _tag: "add", keybinding: { ...send, key: "mod+enter" } },
    { _tag: "remove", keybinding: { key: "enter", command: "-composer.send", when: "composer" } },
  ])
  expect(edited.ok && JSON.parse(edited.text)).toEqual([
    { key: "mod+enter", command: "composer.send", when: "composer" },
  ])
})

test("a file the app cannot read is refused, with the problem the watch reports", () => {
  const add = [{ _tag: "add", keybinding: toggle }] as const
  expect(editKeybindingsText("[{", add)).toEqual({ ok: false, reason: "notJson", entry: null })
  expect(editKeybindingsText("{}", add)).toEqual({ ok: false, reason: "notAList", entry: null })
  expect(editKeybindingsText(`[{ "key": "" }]`, add)).toEqual({
    ok: false,
    reason: "invalidEntry",
    entry: 1,
  })
})
