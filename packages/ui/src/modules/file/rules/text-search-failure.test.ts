import { expect, test } from "vitest"
import { textSearchFailure } from "./text-search-failure.ts"

test("an invalid regular expression gives git's reason without where git found it", () => {
  expect(
    textSearchFailure({
      _tag: "InvalidSearchPattern",
      gitMessage: "fatal: -e option, 'foo(': missing closing parenthesis",
    }),
  ).toEqual({ kind: "invalid", reason: "missing closing parenthesis" })
})
