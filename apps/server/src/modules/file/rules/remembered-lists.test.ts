import { expect, test } from "vitest"
import { listKey, rememberedLists } from "./remembered-lists.ts"

const list = { paths: ["a.ts"], truncated: false }

test("a session's list goes once a folder it was listed from closes its feed", () => {
  const lists = rememberedLists()
  lists.set(listKey("s1"), "g1", ["/repo/a", "/repo/b"], list)
  lists.set(listKey("s2"), "g2", ["/repo/c"], list)
  lists.closed("/repo/b")
  expect(lists.has(listKey("s1"))).toBe(false)
  expect(lists.get(listKey("s2"), "g2")).toBe(list)
})

test("forgetting a session drops its lists for every folder, and no other session's", () => {
  const lists = rememberedLists()
  lists.set(listKey("s1"), "g1", ["/repo"], list)
  lists.set(listKey("s1", "sub"), "g1", ["/repo"], list)
  lists.set(listKey("s10"), "g1", ["/repo"], list)
  lists.forgetSession("s1")
  expect(lists.has(listKey("s1"))).toBe(false)
  expect(lists.has(listKey("s1", "sub"))).toBe(false)
  expect(lists.has(listKey("s10"))).toBe(true)
})
