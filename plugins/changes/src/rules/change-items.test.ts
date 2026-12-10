import { expect, test } from "vitest"
import { changeItems } from "./change-items.ts"

test("splits each path into its name and folder, shows the whole path on hover, and says where a renamed file comes from", () => {
  expect(
    changeItems([
      { path: "README.md", previousPath: null, status: "modified", added: 1, deleted: 0 },
      { path: "src/lib/b.ts", previousPath: "a.ts", status: "renamed", added: 0, deleted: 0 },
    ]),
  ).toEqual([
    {
      id: "README.md",
      name: "README.md",
      folder: "",
      status: "modified",
      added: 1,
      deleted: 0,
      title: "README.md",
    },
    {
      id: "src/lib/b.ts",
      name: "b.ts",
      folder: "src/lib",
      status: "renamed",
      added: 0,
      deleted: 0,
      title: "src/lib/b.ts\nRenamed from a.ts",
    },
  ])
})
