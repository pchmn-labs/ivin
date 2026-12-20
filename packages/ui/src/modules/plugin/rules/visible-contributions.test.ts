import { expect, test } from "vitest"
import { isOpenSlot, undeclaredSlot, visibleContributions } from "./visible-contributions.ts"

const c = (id: string, extra: object = {}) => ({
  id,
  slot: "composer.status",
  order: 0,
  replaces: undefined as string | undefined,
  tool: undefined as string | undefined,
  ...extra,
})
const ids = (list: ReadonlyArray<{ id: string }>) => list.map((x) => x.id)

test("contributions come by ascending order, ties by registration", () => {
  const all = [c("a", { order: 2 }), c("b", { order: 1 }), c("c", { order: 1 })]
  expect(ids(visibleContributions(all, "composer.status"))).toEqual(["b", "c", "a"])
})

test("only the slot's contributions and the matching tool's show", () => {
  const all = [
    c("a"),
    c("b", { slot: "transcript.toolCall", tool: "Bash" }),
    c("d", { slot: "transcript.toolCall" }),
  ]
  expect(ids(visibleContributions(all, "transcript.toolCall", "Read"))).toEqual(["d"])
  expect(ids(visibleContributions(all, "transcript.toolCall", "Bash"))).toEqual(["b", "d"])
})

test("a contribution hides the one it replaces", () => {
  const all = [c("a"), c("b", { replaces: "a" })]
  expect(ids(visibleContributions(all, "composer.status"))).toEqual(["b"])
})

test("a hidden contribution does not hide the one it replaces", () => {
  const all = [c("a"), c("b", { replaces: "a" }), c("c", { replaces: "b" })]
  expect(ids(visibleContributions(all, "composer.status"))).toEqual(["a", "c"])
})

test("a plugin's slot is open while the plugin that declares it is active; the app's always are", () => {
  expect(isOpenSlot("test.row-end", new Set(["test.row-end"]))).toBe(true)
  expect(isOpenSlot("test.row-end", new Set())).toBe(false)
  expect(isOpenSlot("sidebar.panel", new Set())).toBe(true)
})

test("a slot is undeclared when no active plugin can declare it, and silent while its plugin is away", () => {
  const active = new Set(["test", "other"])
  expect(undeclaredSlot("test.nope", new Set(["test.row-end"]), active)).toBe("test.nope")
  expect(undeclaredSlot("nowhere", new Set(), active)).toBe("nowhere")
  expect(undeclaredSlot("gone.row-end", new Set(), active)).toBeNull()
  expect(undeclaredSlot("test.row-end", new Set(["test.row-end"]), active)).toBeNull()
})
