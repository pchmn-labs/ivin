import { expect, test } from "vitest"
import { shownFolderOf, withShownFolder } from "./shown-folder.ts"

const session = { id: "s1", workingFolder: "/dev/shop/.worktrees/fix" }

test("a picked folder is shown until the working folder is picked again", () => {
  const picked = withShownFolder(new Map(), session, "/dev/shop")
  expect(shownFolderOf(picked, session)).toBe("/dev/shop")
  expect(shownFolderOf(withShownFolder(picked, session, session.workingFolder), session)).toBe(
    undefined,
  )
})

test("a session moved to another working folder shows its new one", () => {
  const picked = withShownFolder(new Map(), session, "/dev/shop")
  const moved = { ...session, workingFolder: "/dev/shop/.worktrees/other" }
  expect(shownFolderOf(picked, moved)).toBe(undefined)
})
