import { expect, test } from "vitest"
import { copyPathItems } from "./copy-path.ts"

test("a file's menu copies its whole path, and its relative path only when it is inside the folder", () => {
  const copied: Array<string> = []
  const items = (path: string) =>
    copyPathItems("/work/app", path, (text) => copied.push(text)).flatMap((item) =>
      typeof item === "object" && "label" in item ? [item] : [],
    )
  const inside = items("src/a.ts")
  expect(inside.map((item) => item.label)).toEqual(["Copy Path", "Copy Relative Path"])
  for (const item of inside) item.onSelect()
  expect(copied).toEqual(["/work/app/src/a.ts", "src/a.ts"])
  expect(items("/etc/hosts").map((item) => item.label)).toEqual(["Copy Path"])
})
