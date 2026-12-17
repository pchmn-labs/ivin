import { expect, test } from "vitest"
import { checkoutOf, isInside, isRunFolderOf, projectAppDir } from "./app-folders.ts"

const checkouts = [
  { project: "/p", root: "/p" },
  { project: "/p", root: "/w/p-feature" },
  { project: "/q", root: "/p/nested" },
]

test("a folder is inside a root only at a path boundary", () => {
  expect(isInside("/p/a", "/p")).toBe(true)
  expect(isInside("/p", "/p/")).toBe(true)
  expect(isInside("/pa", "/p")).toBe(false)
  expect(isInside("/anything", "/")).toBe(true)
})

test("the project of a project mini-app id is read from its path", () => {
  expect(projectAppDir("/p", "/p/.ivin/apps/demo")).toBe("demo")
  expect(projectAppDir("/p", "/p/.ivin/apps/demo/deeper")).toBeNull()
  expect(projectAppDir("/p", "/q/.ivin/apps/demo")).toBeNull()
  expect(projectAppDir("/p", "/p/.ivin/apps/")).toBeNull()
})

test("the deepest checkout holding a folder owns it", () => {
  expect(checkoutOf("/w/p-feature/src", checkouts)?.project).toBe("/p")
  expect(checkoutOf("/p/nested/x", checkouts)?.project).toBe("/q")
  expect(checkoutOf("/elsewhere", checkouts)).toBeNull()
})

test("a run folder is the mini-app's folder in one of the project's checkouts", () => {
  const id = "/p/.ivin/apps/demo"

  expect(isRunFolderOf("/p", id, id, checkouts)).toBe(true)
  expect(isRunFolderOf("/p", id, "/w/p-feature/.ivin/apps/demo", checkouts)).toBe(true)
  expect(isRunFolderOf("/p", id, "/w/p-feature/.ivin/apps/other", checkouts)).toBe(false)
  expect(isRunFolderOf("/p", id, "/p/nested/.ivin/apps/demo", checkouts)).toBe(false)
  expect(isRunFolderOf("/p", id, "/tmp/.ivin/apps/demo", checkouts)).toBe(false)
})
