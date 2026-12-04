import { expect, test } from "vitest"
import type { ProjectTabs, SubView } from "@ivin/contracts/tab"
import { closeTabs } from "./close-tabs.ts"
import { pageTabKey } from "@ivin/contracts/tab"

const bar = (ids: ReadonlyArray<string>, selected: string | null): ProjectTabs => ({
  projectPath: "/p",
  tabs: ids.map((sessionId) => ({ kind: "session", sessionId, projectPath: "/p" })),
  selectedSessionId: selected,
  selectedPage: null,
})

test.each([
  [["a", "b", "c"], "b", ["b"], ["a", "c"], "c"],
  [["a", "b", "c"], "c", ["c"], ["a", "b"], "b"],
  [["a", "b", "c"], "a", ["b"], ["a", "c"], "a"],
  [["a", "b", "c"], "a", ["a", "b"], ["c"], "c"],
  [["a"], "a", ["a"], [], null],
  [["a", "b"], "a", ["z"], ["a", "b"], "a"],
])(
  "closing %j with %s selected, minus %j, leaves %j with %s selected",
  (ids, selected, closed, left, next) => {
    expect(closeTabs(bar(ids, selected), new Set(closed))).toEqual(bar(left, next))
  },
)

test("closing a selected page selects the session tab next to it, and the other way round", () => {
  const page: SubView = { view: "notes/note", params: { id: "1" } }
  const mixed: ProjectTabs = {
    projectPath: "/p",
    tabs: [
      { kind: "session", sessionId: "a", projectPath: "/p" },
      { kind: "page", page, projectPath: "/p" },
    ],
    selectedSessionId: null,
    selectedPage: page,
  }

  expect(closeTabs(mixed, new Set([pageTabKey(page)]))).toEqual(bar(["a"], "a"))
  expect(
    closeTabs({ ...mixed, selectedSessionId: "a", selectedPage: null }, new Set(["a"])),
  ).toEqual({ ...mixed, tabs: [mixed.tabs[1]] })
})
