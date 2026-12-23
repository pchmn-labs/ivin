import type { ProjectTabs } from "@ivin/contracts/tab"
import { expect, test } from "vitest"
import { extendSelection, keysSelectedTogether } from "./tab-selection.ts"

const all = ["a", "b", "c", "d", "e"]
const barShowing = (shown: string | null, keys = all): ProjectTabs => ({
  projectPath: "/p",
  tabs: keys.map((sessionId) => ({ kind: "session", sessionId, projectPath: "/p" })),
  groups: [],
  selectedSessionId: shown,
  selectedPage: null,
})
const bar = barShowing("c")

test("a range runs from the shown tab, either way, and replaces the last one", () => {
  const right = extendSelection(bar, null, "e", "range", all)
  expect(keysSelectedTogether(bar, right)).toEqual(["c", "d", "e"])
  const left = extendSelection(bar, right, "b", "range", all)
  expect(keysSelectedTogether(bar, left)).toEqual(["b", "c"])
})

test("a range leaves out the tabs that are not drawn, but never the shown one", () => {
  const range = extendSelection(bar, null, "e", "range", ["a", "e"])
  expect(keysSelectedTogether(bar, range)).toEqual(["c", "e"])
})

test("a toggle adds a tab or takes it out, and the shown one stays", () => {
  const two = extendSelection(bar, null, "a", "toggle", all)
  const three = extendSelection(bar, two, "e", "toggle", all)
  expect(keysSelectedTogether(bar, three)).toEqual(["a", "c", "e"])
  const without = extendSelection(bar, three, "a", "toggle", all)
  const shownKept = extendSelection(bar, without, "c", "toggle", all)
  expect(keysSelectedTogether(bar, shownKept)).toEqual(["c", "e"])
})

test("showing another tab ends the selection, and a closed tab leaves it", () => {
  const range = extendSelection(bar, null, "e", "range", all)
  expect(keysSelectedTogether(barShowing("d"), range)).toEqual([])
  expect(keysSelectedTogether(barShowing("c", ["c", "e"]), range)).toEqual(["c", "e"])
  expect(keysSelectedTogether(barShowing("c", ["c"]), range)).toEqual([])
})
