import { expect, test } from "vitest"
import { runKey, runOfKey } from "./run-key.ts"

test("a run's key keeps its project, so two projects' runs of one mini-app differ", () => {
  expect(runKey("a", undefined, "/p1")).not.toBe(runKey("a", undefined, "/p2"))
  expect(runOfKey(runKey("a", "/w", "/p1"))).toEqual({
    appId: "a",
    folder: "/w",
    projectPath: "/p1",
  })
  expect(runOfKey(runKey("a", undefined))).toEqual({ appId: "a" })
})
