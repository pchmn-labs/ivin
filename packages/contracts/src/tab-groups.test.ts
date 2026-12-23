import { expect, test } from "vitest"
import { gatherGroups, putInGroup, withNewGroup, type GroupedKeys } from "./tab-groups.ts"

const group = (id: string, ...keys: string[]) =>
  ({ id, name: id, color: "blue", folded: false, keys }) as const
const shape = ({ keys, groups }: GroupedKeys) => ({
  keys: keys.join(""),
  groups: Object.fromEntries(groups.map(({ id, keys: own }) => [id, own.join("")])),
})
const bar: GroupedKeys = {
  keys: ["a", "b", "c", "d", "e"],
  groups: [group("g", "b", "c", "d")],
}

test("a tab between two of a group goes after the group, and an emptied group goes", () => {
  expect(
    shape(
      gatherGroups({ keys: ["b", "a", "d", "c"], groups: [group("x"), group("g", "b", "c", "d")] }),
    ),
  ).toEqual({ keys: "bdca", groups: { g: "bdc" } })
})

test("a tab joins a group at its end, from either side", () => {
  expect(shape(putInGroup(bar, ["a"], "g"))).toEqual({ keys: "bcdae", groups: { g: "bcda" } })
  expect(shape(putInGroup(bar, ["e"], "g"))).toEqual({ keys: "abcde", groups: { g: "bcde" } })
})

test("a tab dropped in a group takes the place it is dropped at", () => {
  expect(shape(putInGroup(bar, ["e"], "g", ["a", "b", "e", "c", "d"]))).toEqual({
    keys: "abecd",
    groups: { g: "becd" },
  })
})

test("a tab taken out of the middle of its group stands after it", () => {
  expect(shape(putInGroup(bar, ["c"], null))).toEqual({ keys: "abdce", groups: { g: "bd" } })
})

test("a group or a tab that is gone changes nothing", () => {
  expect(putInGroup(bar, ["a"], "gone")).toBe(bar)
  expect(putInGroup(bar, ["gone"], "g")).toBe(bar)
})

test("a new group takes its tab from its former group, with the first colour no group uses", () => {
  const next = withNewGroup(bar, ["c"], { id: "n", name: "New" })
  expect(shape(next)).toEqual({ keys: "abdce", groups: { g: "bd", n: "c" } })
  expect(next.groups.map(({ color }) => color)).toEqual(["blue", "purple"])
})

test("several tabs join a group at its end, and those already in it keep their place", () => {
  expect(shape(putInGroup(bar, ["e", "c", "a"], "g"))).toEqual({
    keys: "bcdae",
    groups: { g: "bcdae" },
  })
})

test("a new group of several tabs stands where the first of them stood", () => {
  const next = withNewGroup(bar, ["e", "a", "gone"], { id: "n", name: "New" })
  expect(shape(next)).toEqual({ keys: "aebcd", groups: { n: "ae", g: "bcd" } })
})
