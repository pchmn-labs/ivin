import { expect, test } from "vitest"
import { workingSessions } from "./working-sessions.ts"

const session = (
  id: string,
  projectPath: string,
  status: "working" | "waiting" | "in_background" | "idle" | "failed",
  since: number,
  unseen = false,
) => ({ id, projectPath, status, unseen, statusChangedAt: { epochMilliseconds: since } })

const projects = [{ path: "/a" }, { path: "/b" }]
const ids = (sessions: ReadonlyArray<{ readonly id: string }>) => sessions.map((s) => s.id)

test("waiting sessions need you, working ones run, unseen ones finished, and the others are left out", () => {
  const groups = workingSessions(
    [
      session("waits", "/a", "waiting", 1),
      session("works", "/a", "working", 1),
      session("idle", "/a", "idle", 1),
      session("failed", "/a", "failed", 1),
      session("idle-unseen", "/a", "idle", 2, true),
      session("failed-unseen", "/a", "failed", 3, true),
    ],
    projects,
    null,
  )

  expect(ids(groups.needsYou)).toEqual(["waits"])
  expect(ids(groups.running)).toEqual(["works"])
  expect(ids(groups.finished)).toEqual(["idle-unseen", "failed-unseen"])
})

test("each group goes project by project in their order, longest in its status first", () => {
  const groups = workingSessions(
    [
      session("b-new", "/b", "working", 30),
      session("a-new", "/a", "working", 20),
      session("b-old", "/b", "working", 10),
      session("a-old", "/a", "working", 15),
      session("b-waits", "/b", "waiting", 5),
      session("a-waits", "/a", "waiting", 50),
    ],
    projects,
    null,
  )

  expect(ids(groups.running)).toEqual(["a-old", "a-new", "b-old", "b-new"])
  expect(ids(groups.needsYou)).toEqual(["a-waits", "b-waits"])
})

test("the session on screen and the sessions of closed projects are left out", () => {
  const groups = workingSessions(
    [
      session("on-screen", "/a", "waiting", 1),
      session("other-tab", "/a", "waiting", 2),
      session("closed-project", "/gone", "working", 1),
    ],
    projects,
    "on-screen",
  )

  expect(ids(groups.needsYou)).toEqual(["other-tab"])
  expect(groups.running).toEqual([])
})

test("a session in background runs, sorted with the working ones", () => {
  const groups = workingSessions(
    [session("works", "/a", "working", 20), session("rests", "/a", "in_background", 10)],
    projects,
    null,
  )

  expect(ids(groups.running)).toEqual(["rests", "works"])
})
