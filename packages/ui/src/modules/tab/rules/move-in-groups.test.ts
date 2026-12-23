import type { GroupedKeys } from "@ivin/contracts/tab-groups"
import { expect, test } from "vitest"
import { landingOf, moveBy, moveGroup } from "./move-in-groups.ts"

const group = (id: string, ...keys: string[]) =>
  ({ id, name: id, color: "blue", folded: false, keys }) as const
const bar: GroupedKeys = {
  keys: ["a", "b", "c", "d", "e", "f"],
  groups: [group("g", "b", "c"), group("h", "e", "f")],
}

test.each([
  ["a", 1, "bcadef"],
  ["d", -1, "adbcef"],
  ["b", 1, "acbdef"],
  ["b", -1, null],
  ["c", 1, null],
  ["a", -1, null],
] as const)("%s moved by %i", (key, by, expected) => {
  expect(moveBy(bar, key, by)?.join("") ?? null).toBe(expected)
})

test.each([
  ["beside a tab of a group, joins it", { tab: "b" }, "after", true, "bacdef", "g"],
  ["beside a tab outside any group", { tab: "d" }, "after", true, "bcdaef", null],
  ["after a group's name, goes first in it", { groupName: "h" }, "after", true, "bcdaef", "h"],
  ["before a group's name, stays out", { groupName: "h" }, "before", true, "bcdaef", null],
  [
    "after the name of a group with no tab drawn",
    { groupName: "h" },
    "after",
    false,
    "bcdefa",
    null,
  ],
] as const)("a tab dropped %s", (_, target, placement, drawsTabs, keys, groupId) => {
  const landing = landingOf(bar, "a", target, placement, drawsTabs)
  expect({ keys: landing.keys.join(""), groupId: landing.groupId }).toEqual({ keys, groupId })
})

test("the first tab of a group dropped before its name leaves the group", () => {
  const landing = landingOf(bar, "b", { groupName: "g" }, "before", true)
  expect({ keys: landing.keys.join(""), groupId: landing.groupId }).toEqual({
    keys: "abcdef",
    groupId: null,
  })
})

test("a group moves as a whole, past a tab or another whole group", () => {
  expect(moveGroup(bar, "g", "a", "before").join("")).toBe("bcadef")
  expect(moveGroup(bar, "g", "h", "after").join("")).toBe("adefbc")
  expect(moveGroup(bar, "h", "g", "before").join("")).toBe("aefbcd")
})
