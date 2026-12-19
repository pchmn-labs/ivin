import type { MiniApp, MiniAppRun } from "@ivin/plugin-api/ui"
import { expect, test } from "vitest"
import { dotTone, editLine, stateLine } from "./state-line.ts"

const app = (change: Partial<MiniApp> = {}): MiniApp => ({
  id: "/p/.ivin/apps/pods",
  scope: "project",
  projectPath: "/p",
  name: "Pods",
  description: "",
  icon: "pods",
  display: "page",
  accent: null,
  permissions: [],
  commands: [],
  hasEdit: true,
  trust: "trusted",
  permissionsChanged: false,
  hash: "h",
  runs: [],
  ...change,
})

const run = (state: MiniAppRun["state"], sessionId: string | null = null): MiniAppRun => ({
  folder: "/work/ivin-worktrees/pods-restart",
  projectPath: null,
  sessionId,
  state,
})

test("a mini-app waiting for trust says so whatever its run does", () => {
  const running = run({ _tag: "running", port: 4100 })
  expect(stateLine(app({ trust: "new" }), running)).toBe("Not trusted yet")
  expect(stateLine(app({ trust: "changed" }), undefined)).toBe("Changed since you trusted it")
  expect(dotTone(app({ trust: "new" }), running)).toBe("attention")
})

test("each state of a run has its words", () => {
  expect(stateLine(app(), undefined)).toBe("Stopped")
  expect(stateLine(app(), run({ _tag: "installing" }))).toBe("Installing")
  expect(stateLine(app(), run({ _tag: "starting", restarts: 0 }))).toBe("Starting")
  expect(stateLine(app(), run({ _tag: "starting", restarts: 2 }))).toBe("Restarting, 2 of 3")
  expect(stateLine(app(), run({ _tag: "starting", restarts: 5 }))).toBe("Restarting")
  expect(stateLine(app(), run({ _tag: "stopped" }))).toBe("Stopped")
  expect(stateLine(app(), run({ _tag: "running", port: 4100 }))).toBe("Running on :4100")
  expect(stateLine(app(), run({ _tag: "failed", reason: "x", restarts: 3 }))).toBe(
    "Failed after 3 restarts",
  )
})

test("a failed run is red and a starting one pulses", () => {
  expect(dotTone(app(), run({ _tag: "failed", reason: "x", restarts: 3 }))).toBe("danger")
  expect(dotTone(app(), run({ _tag: "installing" }))).toBe("busy")
  expect(dotTone(app(), undefined)).toBe("muted")
})

test("an edit-mode run names the folder of its session", () => {
  const editing = run({ _tag: "running", port: 4100 }, "s1")
  expect(editLine(editing)).toBe("Edit mode from ivin-worktrees/pods-restart")
  expect(editLine(run({ _tag: "running", port: 4100 }))).toBeNull()
})
