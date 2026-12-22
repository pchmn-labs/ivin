import { expect, test } from "vitest"
import { wheelLines } from "./wheel-lines.ts"

test("small moves add up to a line", () => {
  const first = wheelLines(0, 10, 20)
  expect(first).toEqual({ lines: 0, rest: 0.5 })
  expect(wheelLines(first.rest, 10, 20)).toEqual({ lines: 1, rest: 0 })
})

test("a move of several lines scrolls them all, in its direction", () => {
  expect(wheelLines(0, 40, 20).lines).toBe(2)
  expect(wheelLines(0, -40, 20).lines).toBe(-2)
})

test("one event scrolls three lines at most and leaves nothing of the excess", () => {
  expect(wheelLines(0, 200, 20)).toEqual({ lines: 3, rest: 0 })
})

test("a change of direction drops the part of a line kept so far", () => {
  expect(wheelLines(0.5, -20, 20)).toEqual({ lines: -1, rest: 0 })
})
