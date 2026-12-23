import { expect, test } from "vitest"
import { insertAfterFamily } from "./insert-after-family.ts"

test("a child's tab goes after its parent's and the descendants next to it, not after one moved away", () => {
  const descendants = new Set(["child", "grandchild", "moved", "new"])
  expect(
    insertAfterFamily(
      ["a", "parent", "child", "grandchild", "b", "moved", "new"],
      "new",
      "parent",
      descendants,
    ),
  ).toEqual(["a", "parent", "child", "grandchild", "new", "b", "moved"])
})

test("a child's tab goes at the end when its parent has none", () => {
  expect(insertAfterFamily(["a", "new", "b"], "new", "parent", new Set(["new"]))).toEqual([
    "a",
    "b",
    "new",
  ])
})
