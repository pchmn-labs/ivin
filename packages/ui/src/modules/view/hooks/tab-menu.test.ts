import { expect, test, vi } from "vitest"
import type { CoreMenuItem } from "../../../core/components/menu/menu.tsx"
import { tabMenu } from "./use-move-to.ts"

const labelsOf = (items: ReadonlyArray<CoreMenuItem>) =>
  items.map((item) => (item === "separator" ? "-" : "label" in item ? item.label : item.heading))

const own: ReadonlyArray<CoreMenuItem> = [{ label: "Copy Path", onSelect: vi.fn() }]
const moveTo: ReadonlyArray<CoreMenuItem> = [
  { heading: "Move to" },
  { label: "Sheet", onSelect: vi.fn() },
]

test("a tab menu lists rename, its own actions, move to, then close, whatever the tab", () => {
  const items = tabMenu({
    rename: vi.fn(),
    items: own,
    moveTo,
    close: vi.fn(),
    closeMany: vi.fn(),
    noun: "files",
  })
  expect(labelsOf(items)).toEqual([
    "Rename",
    "-",
    "Copy Path",
    "-",
    "Move to",
    "Sheet",
    "-",
    "Close",
    "Close other files",
    "Close files to the left",
    "Close files to the right",
    "Close all files",
  ])
})

test("a tab menu draws no separator for a section it does not have", () => {
  expect(labelsOf(tabMenu({ close: vi.fn() }))).toEqual(["Close"])
})
