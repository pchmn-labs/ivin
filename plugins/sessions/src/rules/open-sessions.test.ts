import { expect, test } from "vitest"
import { openSessions } from "./open-sessions.ts"

test("the sessions with a tab come in tab bar order, without the page tabs", () => {
  const sessions = ["a", "b", "c"].map((id) => ({ id }))
  const tabs = [
    { projectPath: "/p", sessionId: "c" },
    { projectPath: "/p", view: "notes/board", params: {} },
    { projectPath: "/p", sessionId: "a" },
  ]

  expect(openSessions(sessions, tabs).map((s) => s.id)).toEqual(["c", "a"])
})

test("a tab whose session has not arrived yet is left out", () => {
  expect(
    openSessions(
      [{ id: "a" }],
      [
        { projectPath: "/p", sessionId: "x" },
        { projectPath: "/p", sessionId: "a" },
      ],
    ),
  ).toEqual([{ id: "a" }])
})
