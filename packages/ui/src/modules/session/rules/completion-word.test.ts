import { expect, test } from "vitest"
import { chosenWordEnd, completionWord, pickedText } from "./completion-word.ts"

test("a / that starts the draft opens on the letters after it", () => {
  expect(completionWord("/", 1, "/", true)).toEqual({ start: 0, end: 1, query: "" })
  expect(completionWord("/rev", 4, "/", true)).toEqual({ start: 0, end: 4, query: "rev" })
  expect(completionWord("/review some text", 3, "/", true)).toEqual({
    start: 0,
    end: 7,
    query: "review",
  })
})

test("a / in the middle of a sentence or in a path opens nothing", () => {
  expect(completionWord("see /rev", 8, "/", true)).toBeNull()
  expect(completionWord("src/a", 5, "/", true)).toBeNull()
  expect(completionWord("/review then", 12, "/", true)).toBeNull()
})

test("a trigger anywhere opens when the completion does not need the start", () => {
  expect(completionWord("look at @src", 12, "@", false)).toEqual({
    start: 8,
    end: 12,
    query: "src",
  })
  expect(completionWord("mail a@b", 8, "@", false)).toBeNull()
})

test("a caret before the trigger, or no caret, opens nothing", () => {
  expect(completionWord("/rev", 0, "/", true)).toBeNull()
  expect(completionWord("/rev", null, "/", true)).toBeNull()
})

test("a pick adds a space after the label unless one follows already", () => {
  expect(pickedText({ start: 0, end: 4, query: "rev" }, "/", "review", "/rev", false)).toBe(
    "/review ",
  )
  expect(pickedText({ start: 0, end: 4, query: "rev" }, "/", "review", "/rev it", false)).toBe(
    "/review",
  )
})

test("the first word is chosen once it is the trigger and an item's exact label", () => {
  const completion = {
    trigger: "/",
    atStart: true,
    title: "",
    items: (query: string) =>
      ["review", "prototype"]
        .filter((name) => name.startsWith(query))
        .map((name) => ({ id: name, label: name })),
    empty: () => "",
  }
  expect(chosenWordEnd("/prototype some text", completion)).toBe(10)
  expect(chosenWordEnd("/proto", completion)).toBeNull()
  expect(chosenWordEnd("run /review", completion)).toBeNull()
})

test("a picked folder keeps its trailing slash and gets no space after", () => {
  expect(pickedText({ start: 0, end: 4, query: "pac" }, "@", "packages/", "@pac", true)).toBe(
    "@packages/",
  )
})

test("a quoted word runs over spaces to its closing quote, and the query leaves the quote out", () => {
  expect(completionWord('read @"my dir/re', 16, "@", false)).toEqual({
    start: 5,
    end: 16,
    query: "my dir/re",
  })
  expect(completionWord('@"my dir/a" and more', 6, "@", false)).toEqual({
    start: 0,
    end: 11,
    query: "my dir/a",
  })
  expect(completionWord('@"done" then @x', 15, "@", false)).toEqual({
    start: 13,
    end: 15,
    query: "x",
  })
})
