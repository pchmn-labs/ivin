import { expect, test } from "vitest"
import type { Command } from "./command.ts"
import { choiceRows, focusGroup, paletteRows, recordRecent } from "./palette.ts"

const command = (id: string, title: string, group: string): Command => ({
  id,
  title,
  group,
  pluginId: null,
})

const commands = [
  command("settings.open", "Open settings", "App"),
  command("terminal.new", "New terminal", "Terminal"),
  command("session.archive", "Archive session", "Session"),
  command("composer.send", "Send", "Composer"),
  command("composer.chooseModel", "Choose the model", "Composer"),
]

const captions = (rows: ReturnType<typeof paletteRows>) =>
  rows.flatMap((row) => (row.caption === undefined ? [] : [row.caption]))

test("with nothing typed, the recent commands come first, then every group, App last", () => {
  const rows = paletteRows({ commands, recent: ["terminal.new"], focused: null, query: "" })
  expect(rows.map((row) => row.id)).toEqual([
    "recent:terminal.new",
    "session.archive",
    "composer.send",
    "composer.chooseModel",
    "terminal.new",
    "settings.open",
  ])
  expect(captions(rows).map((c) => c.label)).toEqual([
    "Recently used",
    "Session",
    "Composer",
    "Terminal",
    "App",
  ])
})

test("the group of the area that had the focus comes first, with its note", () => {
  const rows = paletteRows({ commands, recent: [], focused: "Composer", query: "" })
  expect(captions(rows)[0]).toEqual({ label: "Composer", note: "where the focus was" })
  expect(captions(rows).filter((c) => c.note !== undefined)).toHaveLength(1)
})

test("a recent command the palette does not list is left out", () => {
  const rows = paletteRows({ commands, recent: ["gone.command"], focused: null, query: "" })
  expect(rows.some((row) => row.id.startsWith("recent:"))).toBe(false)
  expect(captions(rows)[0]?.label).toBe("Session")
})

test("typed letters give one flat list, ranked by title, with no captions", () => {
  const rows = paletteRows({ commands, recent: ["terminal.new"], focused: "Composer", query: "se" })
  expect(rows.map((row) => row.id)).toEqual([
    "composer.send",
    "composer.chooseModel",
    "settings.open",
    "session.archive",
  ])
  expect(captions(rows)).toEqual([])
  expect(rows[0]?.match).toEqual([0, 1])
})

test("a command run again moves to the front, and only the last three are kept", () => {
  expect(recordRecent(["a", "b", "c"], "d")).toEqual(["d", "a", "b"])
  expect(recordRecent(["a", "b", "c"], "c")).toEqual(["c", "a", "b"])
})

test("the closest area that names a group gives the focus group", () => {
  expect(focusGroup(["unknown", "editor", "composer"])).toBe("Editor")
  expect(focusGroup([])).toBeNull()
})

test("choices filter by label and keep their order with nothing typed", () => {
  const choices = [
    { id: "opus", label: "Opus", current: true },
    { id: "sonnet", label: "Sonnet" },
  ]
  expect(choiceRows(choices, "").map((row) => row.choice.id)).toEqual(["opus", "sonnet"])
  expect(choiceRows(choices, "son").map((row) => row.choice.id)).toEqual(["sonnet"])
})
