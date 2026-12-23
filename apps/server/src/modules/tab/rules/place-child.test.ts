import type { GroupedKeys } from "@ivin/contracts/tab-groups"
import { expect, test } from "vitest"
import { placeChild } from "./place-child.ts"

const family = {
  parentId: "parent",
  parentTitle: "Redesign the checkout",
  descendants: new Set(["child", "new"]),
}
const group = { id: "g", name: "Checkout", color: "blue", folded: true } as const

test("a child joins its parent's group after the parent's other children in it", () => {
  const bar: GroupedKeys = {
    keys: ["parent", "child", "other", "b", "new"],
    groups: [{ ...group, keys: ["parent", "child", "other"] }],
  }
  expect(placeChild(bar, "new", family, "n")).toEqual({
    keys: ["parent", "child", "new", "other", "b"],
    groups: [{ ...group, keys: ["parent", "child", "new", "other"] }],
  })
})

test("a child the user took out of the group does not take the next one out with it", () => {
  const bar: GroupedKeys = {
    keys: ["parent", "child", "new"],
    groups: [{ ...group, keys: ["parent"] }],
  }
  expect(placeChild(bar, "new", family, "n").groups[0]?.keys).toEqual(["parent", "new"])
})

test("a parent outside any group gets one named after it, with the child", () => {
  expect(placeChild({ keys: ["a", "parent", "b", "new"], groups: [] }, "new", family, "n")).toEqual(
    {
      keys: ["a", "parent", "new", "b"],
      groups: [
        {
          id: "n",
          name: "Redesign the checkout",
          color: "blue",
          folded: false,
          keys: ["parent", "new"],
        },
      ],
    },
  )
})

test("no group is created without an id for it, nor when the parent has no tab", () => {
  expect(placeChild({ keys: ["parent", "b", "new"], groups: [] }, "new", family, null)).toEqual({
    keys: ["parent", "new", "b"],
    groups: [],
  })
  expect(placeChild({ keys: ["a", "new"], groups: [] }, "new", family, "n").groups).toEqual([])
})
