import { expect, test } from "vitest"
import { readFileSync } from "node:fs"

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8")

const policy = /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(html)![1]!

const directives = new Map(
  policy.split(";").map((part) => {
    const [name = "", ...sources] = part.trim().split(/\s+/)
    return [name, sources] as const
  }),
)

test("the renderer fetches only from its own origin and the sent images", () => {
  expect(directives.get("default-src")).toEqual(["'self'"])
  expect(directives.get("connect-src")).toEqual(["'self'", "ivin-image:"])
})

test("a page cannot rebase its URLs or submit a form", () => {
  expect(directives.get("base-uri")).toEqual(["'none'"])
  expect(directives.get("form-action")).toEqual(["'none'"])
})

test("no directive allows a remote origin or any origin", () => {
  for (const sources of directives.values()) {
    expect(sources.filter((source) => /^(\*|https?:|wss?:)/.test(source))).toEqual([])
  }
})
