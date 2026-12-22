import { expect, test } from "vitest"
import { queryRefusal } from "./query-refusal.ts"

test.each([
  ["a shorthand query", "{ viewer { login } }"],
  [
    "a query and its fragment",
    "query Q($n: Int = 1) { a(first: $n) { ...f } } fragment f on A { b }",
  ],
  ["a query named mutation", "query mutation { mutation: viewer { login } }"],
  ["an alias named after an object's own member", "{ constructor: viewer { toString: login } }"],
  ["a default value in braces", "query($a: In = { b: [1] }) { c(a: $a) }"],
  ["the word in a string", 'query { search(query: "} mutation { a }") { b } }'],
  ["the word in a block string", 'query { search(query: """} \\""" mutation { a }""") { b } }'],
  ["Windows line ends", "# a query\r\nquery {\r\n  a\r\n}\r\n"],
  ["the word in a comment", "# mutation { a }\nquery { b # } mutation {\n }"],
])("%s runs", (_name, document) => {
  expect(queryRefusal(document)).toBeNull()
})

test.each([
  ["a mutation", "mutation { a }"],
  ["a subscription", "subscription { a }"],
  ["a mutation after a query", "query { a } mutation { b }"],
  ["a mutation against a query, with no space", "{a}mutation{b}"],
  ["a mutation after a comma", "{ a },,mutation { b }"],
  ["a mutation after a byte order mark", "\uFEFFmutation { a }"],
  ["a mutation after a comment", "# a query {\nmutation { b }"],
  ["a mutation after a comment ended by a carriage return", "{ a } # b\rmutation { c }"],
  ["a mutation after a fragment", "fragment f on A { b } mutation { c }"],
  [
    "a mutation after a string that ends with a backslash",
    '{ a(b: "\\\\") } mutation { c(d: "") }',
  ],
  ["a mutation after an empty string", '{ a(b: "") } mutation { c(d: "") }'],
  ["a mutation after a block string", '{ a(b: """ " """) } mutation { c(d: """ " """) }'],
  [
    "a mutation in what only looks like a block string, opened in a comment after a carriage return",
    'fragment F on R { i(l: [ #\r"""\n "a"]) { n } } mutation { a } # """]) { n } } query { v }',
  ],
  ["a schema definition", "type A { b: C }"],
  ["a fragment alone", "fragment f on A { b }"],
  ["an empty document", " # nothing\n"],
  ["a selection left open", "query { a"],
  ["a string left open", '{ a(b: "c\n") } mutation { d }'],
  ["a bracket closed by another", "{ a(b: 1} ) }"],
])("%s is refused", (_name, document) => {
  expect(queryRefusal(document)).not.toBeNull()
})
