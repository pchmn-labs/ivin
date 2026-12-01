import { describe, expect, it } from "vitest"
import { searchPattern, splitMessageReferences, splitTextReferences } from "./text-references.ts"

const issue = searchPattern(/(?<![\w&/#])#\d+\b/)!
const mention = searchPattern(/@\w+/)!

describe("splitTextReferences", () => {
  it("keeps text with no match as one piece", () => {
    expect(splitTextReferences("nothing here", [issue])).toEqual([
      { kind: "text", text: "nothing here" },
    ])
  })

  it("splits every match out of the text", () => {
    expect(splitTextReferences("see #45 and #7.", [issue])).toEqual([
      { kind: "text", text: "see " },
      { kind: "reference", index: 0, text: "#45" },
      { kind: "text", text: " and " },
      { kind: "reference", index: 0, text: "#7" },
      { kind: "text", text: "." },
    ])
  })

  it("takes the earliest match across patterns, with its pattern's index", () => {
    expect(splitTextReferences("@paul on #3", [issue, mention])).toEqual([
      { kind: "reference", index: 1, text: "@paul" },
      { kind: "text", text: " on " },
      { kind: "reference", index: 0, text: "#3" },
    ])
  })

  it("reads text before the match for a lookbehind", () => {
    expect(splitTextReferences("a#4 &#38; #5", [issue])).toEqual([
      { kind: "text", text: "a#4 &#38; " },
      { kind: "reference", index: 0, text: "#5" },
    ])
  })
})

describe("searchPattern", () => {
  it("refuses a pattern that matches empty text", () => {
    expect(searchPattern(/\d*/)).toBeNull()
  })

  it("keeps the flags and searches globally", () => {
    expect(searchPattern(/abc/iy)!.flags).toBe("gi")
  })
})

describe("splitMessageReferences", () => {
  it("leaves inline code and image markers as text", () => {
    expect(splitMessageReferences("`#8` [Image #1] #9", [issue])).toEqual([
      { kind: "text", text: "`#8`" },
      { kind: "text", text: " " },
      { kind: "text", text: "[Image #1]" },
      { kind: "text", text: " " },
      { kind: "reference", index: 0, text: "#9" },
    ])
  })
})
