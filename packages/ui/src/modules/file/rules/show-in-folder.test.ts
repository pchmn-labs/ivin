import { expect, test } from "vitest"
import { absoluteFilePath, fileOpeningItems, showInFolderLabel } from "./show-in-folder.ts"

test("the button that shows a file in the file manager is named for the platform", () => {
  expect(showInFolderLabel("darwin")).toBe("Show in Finder")
  expect(showInFolderLabel("win32")).toBe("Show in File Explorer")
  expect(showInFolderLabel("linux")).toBe("Show in Folder")
})

test("a path in the working folder is joined to it, and one outside it is kept", () => {
  expect(absoluteFilePath("/work/app", "src/a.ts")).toBe("/work/app/src/a.ts")
  expect(absoluteFilePath("/work/app/", "src/a.ts")).toBe("/work/app/src/a.ts")
  expect(absoluteFilePath("/work/app", "/etc/hosts")).toBe("/etc/hosts")
})

test("a file's menu offers to open it only where a desktop bridge exists", () => {
  expect(
    fileOpeningItems(
      undefined,
      () => {},
      () => {},
    ),
  ).toEqual([])
  expect(
    fileOpeningItems(
      "darwin",
      () => {},
      () => {},
    ),
  ).toHaveLength(2)
})
