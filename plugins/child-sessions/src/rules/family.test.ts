import type { Session } from "@ivin/plugin-api/ui"
import { expect, test } from "vitest"
import { countText, familyOf, needsYouText, waitingFirst } from "./family.ts"

const session = (id: string, given: Partial<Session> = {}) =>
  ({
    id,
    parentSessionId: null,
    status: "idle",
    archivedAt: null,
    createdAt: { epochMilliseconds: 0 },
    ...given,
  }) as Session
const child = (id: string, at: number, given: Partial<Session> = {}) =>
  session(id, {
    parentSessionId: "me",
    createdAt: { epochMilliseconds: at },
    ...given,
  })
const ids = (family: ReturnType<typeof familyOf>) => family.map((relative) => relative.session.id)

test("the parent comes first, then the session's own children, oldest first", () => {
  const sessions = [child("late", 2), session("other"), child("early", 1), session("me")]
  expect(ids(familyOf("me", session("parent"), sessions))).toEqual(["parent", "early", "late"])
})

test("a child that waits for the user comes before older ones, after the parent", () => {
  const family = familyOf("me", session("parent"), [
    child("a", 1),
    child("b", 2, { status: "waiting" }),
    child("c", 3),
  ])
  expect(ids(waitingFirst(family))).toEqual(["parent", "b", "a", "c"])
  expect(needsYouText(family)).toBe("1 needs you")
})

test("the parent is not counted as a child", () => {
  const children = [child("a", 1), child("b", 2)]
  expect(countText(familyOf("me", undefined, children))).toBe("2 child sessions")
  expect(countText(familyOf("me", session("parent"), children))).toBe("Parent and 2 child sessions")
})
