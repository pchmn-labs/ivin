import { expect, test } from "vitest"
import { TOOL_WORDS } from "./tool-words.ts"

test("a navigation names the site, or a page when the agent wrote no valid address", () => {
  const { label } = TOOL_WORDS["navigate"]!
  expect(label({ url: "https://github.com/acme" }, true)).toBe("Went to github.com")
  expect(label({ url: "https://github.com/acme" }, false)).toBe("Going to github.com")
  expect(label({ url: "nope" }, true)).toBe("Went to a page")
  expect(label({}, true)).toBe("Went to a page")
})

test("typing never shows the text, which can be a password", () => {
  expect(TOOL_WORDS["type"]!.label({ ref: "e1", text: "hunter2" }, true)).toBe("Typed")
})
