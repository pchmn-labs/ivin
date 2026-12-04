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

test("a file's menu offers to open it only where a desktop bridge exists, and only a safe type", () => {
  const items = (platform: string | undefined, path: string) =>
    fileOpeningItems(
      platform,
      path,
      () => {},
      () => {},
    ).map((item) => (typeof item === "object" && "label" in item ? item.label : ""))
  expect(items(undefined, "/a/b.png")).toEqual([])
  expect(items("darwin", "/a/b.png")).toEqual(["Open with default app", "Show in Finder"])
  expect(items("darwin", "/a/b.command")).toEqual(["Show in Finder"])
})
