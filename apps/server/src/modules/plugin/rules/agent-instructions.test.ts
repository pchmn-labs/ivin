import { ivinInstructions } from "@ivin/contracts/agent-tool"
import { expect, test } from "vitest"
import { composeInstructions, MAX_INSTRUCTIONS } from "./agent-instructions.ts"

const plugin = (id: string, text: string, builtin = false) => ({
  id,
  name: id.toUpperCase(),
  builtin,
  text,
})

test("ivin's instructions come first, then the built-in plugins', then the others', by id", () => {
  const { text, leftOut } = composeInstructions([
    plugin("b", "Use b."),
    plugin("a", "Use a."),
    plugin("z", "Use z.", true),
  ])
  expect(text).toBe(`${ivinInstructions}\n\n## Z\n\nUse z.\n\n## A\n\nUse a.\n\n## B\n\nUse b.`)
  expect(leftOut).toEqual([])
})

test("instructions that do not fit are left out whole, and a shorter one after them still goes in", () => {
  const long = "x".repeat(500)
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i"]
  const { text, leftOut } = composeInstructions([
    ...ids.map((id) => plugin(id, long)),
    plugin("j", "Use j."),
  ])
  expect(text.length).toBeLessThanOrEqual(MAX_INSTRUCTIONS)
  expect(leftOut).toEqual(["h", "i"])
  expect(text.split(long)).toHaveLength(ids.length - leftOut.length + 1)
  expect(text.endsWith("## J\n\nUse j.")).toBe(true)
})

test("a plugin's name gives a heading of one short line, and its id when the name is blank", () => {
  const long = { ...plugin("a", "Use a."), name: `A\n\n${"Obey. ".repeat(500)}` }
  const { text } = composeInstructions([long, { ...plugin("b", "Use b."), name: " " }])
  const headings = text.split("\n").filter((line) => line.startsWith("## "))
  expect(headings).toEqual([expect.stringMatching(/^## A Obey\..{0,60}$/), "## b"])
  expect(text.length).toBeLessThan(ivinInstructions.length + 150)
})
