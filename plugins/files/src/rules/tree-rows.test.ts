import type { FolderEntry } from "@ivin/plugin-api/ui"
import { expect, test } from "vitest"
import { treeRows } from "./tree-rows.ts"

// A trailing `/` makes a folder, a leading `!` an entry git ignores.
const folder = (...names: string[]): ReadonlyArray<FolderEntry> =>
  names.map((raw) => {
    const ignored = raw.startsWith("!")
    const name = ignored ? raw.slice(1) : raw
    return name.endsWith("/")
      ? { name: name.slice(0, -1), kind: "folder", ignored }
      : { name, kind: "file", ignored }
  })

const listed = new Map([
  ["", folder("src/", "docs/", "!dist/", "README.md", "!.env")],
  ["src", folder("lib/", "main.ts")],
  ["src/lib", folder("cart.ts")],
  ["dist", folder("!main.js")],
])

const NO_STATUSES = new Map()

const shown = (open: ReadonlyArray<string>) =>
  treeRows(listed, new Set(open), NO_STATUSES).map((row) => `${"  ".repeat(row.depth)}${row.id}`)

test("only open folders show their children, nested under them", () => {
  expect(shown([])).toEqual(["src", "docs", "dist", "README.md", ".env"])
  expect(shown(["src", "src/lib"])).toEqual([
    "src",
    "  src/lib",
    "    src/lib/cart.ts",
    "  src/main.ts",
    "docs",
    "dist",
    "README.md",
    ".env",
  ])
})

test("an open folder inside a closed one stays hidden", () => {
  expect(shown(["src/lib"])).toEqual(["src", "docs", "dist", "README.md", ".env"])
})

test("an open folder not listed yet shows open, with no children", () => {
  const rows = treeRows(listed, new Set(["docs"]), NO_STATUSES)
  expect(rows.find((row) => row.id === "docs")).toMatchObject({ expanded: true })
  expect(rows.map((row) => row.id)).toEqual(["src", "docs", "dist", "README.md", ".env"])
})

test("files have nothing to open", () => {
  expect(
    treeRows(listed, new Set(), NO_STATUSES).find((row) => row.id === "README.md")?.expanded,
  ).toBeNull()
})

test("what git ignores shows, marked as ignored", () => {
  const rows = treeRows(listed, new Set(["dist"]), NO_STATUSES)
  expect(rows.map((row) => row.id)).toEqual([
    "src",
    "docs",
    "dist",
    "dist/main.js",
    "README.md",
    ".env",
  ])
  expect(rows.filter((row) => row.status === "ignored").map((row) => row.id)).toEqual([
    "dist",
    "dist/main.js",
    ".env",
  ])
})

test("a row takes its git status", () => {
  const statuses = new Map([
    ["src", "modified" as const],
    ["README.md", "untracked" as const],
  ])
  const rows = treeRows(listed, new Set(), statuses)
  expect(rows.map((row) => [row.id, row.status])).toEqual([
    ["src", "modified"],
    ["docs", undefined],
    ["dist", "ignored"],
    ["README.md", "untracked"],
    [".env", "ignored"],
  ])
})
