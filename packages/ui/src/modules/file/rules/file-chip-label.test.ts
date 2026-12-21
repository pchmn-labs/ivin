import { expect, test } from "vitest"
import { chipLabels, linesText } from "./file-chip-label.ts"

test("a path whose name is unique in the message shows only its name", () => {
  expect([...chipLabels(["src/orders/total.ts", "package.json", "/Users/me/.zshrc"])]).toEqual([
    ["src/orders/total.ts", "total.ts"],
    ["package.json", "package.json"],
    ["/Users/me/.zshrc", ".zshrc"],
  ])
})

test("paths of the same name show the parent folders that tell them apart", () => {
  const labels = chipLabels(["src/ui/index.ts", "src/rules/index.ts", "a/x/y.ts", "b/x/y.ts"])
  expect(labels.get("src/ui/index.ts")).toBe("ui/index.ts")
  expect(labels.get("src/rules/index.ts")).toBe("rules/index.ts")
  expect(labels.get("a/x/y.ts")).toBe("a/x/y.ts")
  expect(labels.get("b/x/y.ts")).toBe("b/x/y.ts")
})

test("a file at the root and one in a folder of the same name tell apart", () => {
  const labels = chipLabels(["index.ts", "src/index.ts"])
  expect(labels.get("index.ts")).toBe("index.ts")
  expect(labels.get("src/index.ts")).toBe("src/index.ts")
})

test("an outside path and an inside one with the same folders keep their full paths", () => {
  const labels = chipLabels(["/etc/hosts", "etc/hosts"])
  expect(labels.get("/etc/hosts")).toBe("/etc/hosts")
  expect(labels.get("etc/hosts")).toBe("etc/hosts")
})

test("lines show as one line or a range", () => {
  expect(linesText(undefined)).toBe("")
  expect(linesText({ start: 12, end: 12 })).toBe(":12")
  expect(linesText({ start: 12, end: 20 })).toBe(":12-20")
})
