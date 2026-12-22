import { expect, test } from "vitest"
import type { MiniApp } from "@ivin/contracts/mini-app"
import { attachKey, runKey, runOfKey } from "./run-key.ts"

test("a run's key keeps its project, so two projects' runs of one mini-app differ", () => {
  expect(runKey("a", undefined, "/p1")).not.toBe(runKey("a", undefined, "/p2"))
  expect(runOfKey(runKey("a", "/w", "/p1"))).toEqual({
    appId: "a",
    folder: "/w",
    projectPath: "/p1",
  })
  expect(runOfKey(runKey("a", undefined))).toEqual({ appId: "a" })
})

test("a run is attached again only when a user mini-app goes to or from background", () => {
  const key = runKey("a", undefined, "/p1")
  const user = { scope: "user", display: "page" } as const
  const keyFor = (app: { scope: "user" | "project"; display: "page" | "window" | "background" }) =>
    attachKey(key, app as MiniApp)
  expect(keyFor({ ...user, display: "window" })).toBe(keyFor(user))
  expect(keyFor({ ...user, display: "background" })).not.toBe(keyFor(user))
  expect(keyFor({ scope: "project", display: "background" })).toBe(keyFor(user))
  expect(runOfKey(keyFor({ ...user, display: "background" }))).toEqual(runOfKey(key))
})
