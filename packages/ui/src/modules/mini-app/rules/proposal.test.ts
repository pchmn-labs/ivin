import { expect, test } from "vitest"
import { withProposal } from "./proposal.ts"

const image = { id: "i1", mediaType: "image/png" } as never

test("a proposal fills an empty draft and keeps its images", () => {
  expect(withProposal({ text: "", images: [image] }, "Hello")).toEqual({
    text: "Hello",
    images: [image],
  })
})

test("a proposal goes after the text already in the draft, after a blank line", () => {
  expect(withProposal({ text: "Fix the bug", images: [] }, "Hello").text).toBe(
    "Fix the bug\n\nHello",
  )
})

test("a draft of only whitespace counts as empty", () => {
  expect(withProposal({ text: " \n", images: [] }, "Hello").text).toBe("Hello")
})
