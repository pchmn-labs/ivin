import { expect, test } from "vitest"
import { makeTestSession, testDateTime } from "../../../core/test-session.ts"
import type { SessionHistory } from "../../session/rules/session-history.ts"
import type { Command } from "./command.ts"
import {
  choiceRows,
  focusGroup,
  paletteChips,
  paletteRows,
  rankedSessions,
  recentSessions,
  recordRecent,
  scopeSessions,
  visibleSessions,
  widenScope,
} from "./palette.ts"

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

const session = (id: string, title: string, projectPath: string, at: number, archived = false) =>
  makeTestSession({
    id,
    title,
    projectPath,
    workingFolder: projectPath,
    lastActivityAt: testDateTime(at),
    archivedAt: archived ? testDateTime(at) : null,
  })

test("Backspace widens the scope one chip at a time: project, then Sessions, then both", () => {
  const scoped = { kind: "sessions", projectPath: "/a" } as const
  const all = widenScope(scoped)
  expect(all).toEqual({ kind: "sessions", projectPath: null })
  expect(paletteChips(scoped, "a")).toEqual([
    { id: "sessions", label: "Sessions" },
    { id: "project:/a", label: "a" },
  ])
  expect(paletteChips(all, "a")).toEqual([{ id: "sessions", label: "Sessions" }])
  const both = widenScope(all)
  expect(both).toEqual({ kind: "both" })
  expect(paletteChips(both, "a")).toEqual([])
  expect(widenScope(both)).toEqual(both)
  expect(widenScope({ kind: "commands" })).toEqual({ kind: "both" })
  expect(paletteChips({ kind: "commands" }, null)).toEqual([{ id: "commands", label: "Commands" }])
})

test("visible sessions leave out archived and archiving ones, most recently active first", () => {
  const sessions = [
    session("a", "A", "/a", 1000),
    session("b", "B", "/b", 3000),
    session("c", "C", "/a", 2000, true),
    session("d", "D", "/b", 4000),
  ]
  expect(visibleSessions(sessions, ["d"]).map((s) => s.id)).toEqual(["b", "a"])
  expect(scopeSessions(visibleSessions(sessions, ["d"]), "/a").map((s) => s.id)).toEqual(["a"])
  expect(scopeSessions(visibleSessions(sessions, ["d"]), null).map((s) => s.id)).toEqual(["b", "a"])
})

test("the recent sessions are the three last opened that still exist", () => {
  const sessions = [
    session("a", "A", "/a", 1000),
    session("b", "B", "/b", 2000),
    session("c", "C", "/a", 3000),
    session("d", "D", "/b", 4000),
  ]
  const history: SessionHistory = { entries: ["a", "missing", "b", "c", "d"], index: 4 }
  expect(recentSessions(sessions, history).map((s) => s.id)).toEqual(["d", "c", "b"])
  expect(recentSessions(sessions, { entries: ["a", "b", "c"], index: 1 }).map((s) => s.id)).toEqual(
    ["b", "a"],
  )
  expect(recentSessions(sessions, { entries: ["a"], index: 0 }).map((s) => s.id)).toEqual(["a"])
  expect(recentSessions(sessions, { entries: [], index: -1 })).toEqual([])
})

test("sessions rank by title and can stop at the best few matches", () => {
  const sessions = [
    session("a", "Checkout flow", "/a", 1000),
    session("b", "Fix the cart", "/b", 2000),
    session("c", "Write the docs", "/a", 3000),
  ]
  expect(rankedSessions(sessions, "cart").map((row) => row.session.id)).toEqual(["b"])
  expect(rankedSessions(sessions, "the", 2)).toHaveLength(2)
  expect(rankedSessions(sessions, "docs").map((row) => row.session.id)).toEqual(["c"])
  expect(rankedSessions(sessions, "the")[0]?.match).toEqual([4, 5, 6])
})
