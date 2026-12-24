import { expect, test } from "vitest"
import { checkDiagram } from "./diagram.ts"

const card = (id: string) => ({ id, title: id, icon: "app" })
const valid = { title: "T", cards: [card("a"), card("b")], links: [{ from: "a", to: "b" }] }

const problemsOf = (value: unknown) => {
  const check = checkDiagram(value)
  return check.ok ? [] : check.problems
}

test("a diagram needs no link", () => {
  expect(checkDiagram({ title: "T", cards: [card("a")] })).toEqual({
    ok: true,
    diagram: { title: "T", cards: [card("a")], links: [] },
  })
})

test.each([
  ["cards[1].icon", { ...valid, cards: [card("a"), { ...card("b"), icon: "cloud" }] }],
  ["cards[1].icon", { ...valid, cards: [card("a"), { id: "b", title: "b" }] }],
  ["cards", { ...valid, cards: Array.from({ length: 13 }, (_, i) => card(`${i}`)) }],
  ["links[0].to", { ...valid, links: [{ from: "a", to: "z" }] }],
  ["links[0].from", { ...valid, links: [{ from: "z", to: "a" }] }],
  ["links[0].to", { ...valid, links: [{ from: "a", to: "a" }] }],
  ["cards[1].id", { ...valid, cards: [card("a"), card("a")], links: [] }],
  ["cards[1].main", { ...valid, cards: ["a", "b"].map((id) => ({ ...card(id), main: true })) }],
  ["cards[0].steps", { ...valid, cards: [{ ...card("a"), steps: ["x"] }, card("b")] }],
  [
    "cards[0].lines[0].color",
    { ...valid, cards: [{ ...card("a"), lines: [{ text: "x", color: "red" }] }, card("b")] },
  ],
  ["title", { ...valid, title: "x".repeat(81) }],
  ["title", { cards: valid.cards }],
  ["The diagram", "a drawing"],
  [
    "colors.accent",
    { ...valid, colors: { background: "#ffffff", text: "#111111", accent: "blue" } },
  ],
  [
    "colors.text",
    { ...valid, colors: { background: "#ffffff", text: "#eeeeee", accent: "#0000ff" } },
  ],
])("the error names %s", (field, value) => {
  const problems = problemsOf(value)
  expect(problems).toHaveLength(1)
  expect(problems[0]!.startsWith(`${field} `) || problems[0]!.startsWith(`${field}:`)).toBe(true)
})
