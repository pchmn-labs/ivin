import type { MiniApp, MiniAppRun } from "@ivin/plugin-api/ui"
import { expect, test } from "vitest"
import { shownRun } from "./app-run.ts"
import { groupApps } from "./group-apps.ts"

const base = {
  projectPath: null,
  description: "",
  icon: "",
  display: "page",
  accent: null,
  permissions: [],
  commands: [],
  hasEdit: true,
  trust: "trusted",
  permissionsChanged: false,
  hash: "h",
} as const

const app = (
  id: string,
  scope: MiniApp["scope"],
  runs: ReadonlyArray<MiniAppRun> = [],
): MiniApp => ({
  ...base,
  id,
  scope,
  name: id,
  runs,
})

const running = (folder: string, sessionId: string | null): MiniAppRun => ({
  folder,
  projectPath: null,
  sessionId,
  state: { _tag: "running", port: 4000 },
})

test("the shown run is the edit-mode one when there is one", () => {
  const checkout = running("/p", null)
  const edit = running("/w", "s1")
  expect(shownRun(app("a", "project", [checkout, edit]))).toBe(edit)
  expect(shownRun(app("a", "project", [checkout]))).toBe(checkout)
  expect(shownRun(app("a", "project"))).toBeUndefined()
})

test("the shown run of a user mini-app is the one acting in the project, before one started for none", () => {
  const anyProject = running("/u", null)
  const inProject = { ...running("/u", null), projectPath: "/p" }
  expect(shownRun(app("a", "user", [anyProject, inProject]), "/p")).toBe(inProject)
  expect(shownRun(app("a", "user", [anyProject]), "/p")).toBe(anyProject)
})

test("a background user mini-app shows the run for no project, though a project's run is still there", () => {
  const anyProject = running("/u", null)
  const inProject = { ...running("/u", null), projectPath: "/p" }
  const background = {
    ...app("a", "user", [inProject, anyProject]),
    display: "background" as const,
  }
  expect(shownRun(background, "/p")).toBe(anyProject)
})

test("mini-apps are grouped by where they live, and an empty group is left out", () => {
  const apps = [app("a", "user"), app("b", "project"), app("c", "user")]
  expect(groupApps(apps).map((group) => [group.label, group.apps.map((one) => one.id)])).toEqual([
    ["This project", ["b"]],
    ["Yours · ~/.ivin/apps", ["a", "c"]],
  ])
  expect(groupApps([app("a", "user")]).map((group) => group.label)).toEqual([
    "Yours · ~/.ivin/apps",
  ])
})
