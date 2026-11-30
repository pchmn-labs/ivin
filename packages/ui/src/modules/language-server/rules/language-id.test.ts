import { expect, test } from "vitest"
import { languageIdOf } from "./language-id.ts"

test("TypeScript and JavaScript files, in every variant, get a language id", () => {
  expect(languageIdOf("src/a.ts")).toBe("typescript")
  expect(languageIdOf("a.mts")).toBe("typescript")
  expect(languageIdOf("a.cts")).toBe("typescript")
  expect(languageIdOf("src/App.tsx")).toBe("typescriptreact")
  expect(languageIdOf("a.js")).toBe("javascript")
  expect(languageIdOf("a.mjs")).toBe("javascript")
  expect(languageIdOf("a.cjs")).toBe("javascript")
  expect(languageIdOf("a.jsx")).toBe("javascriptreact")
})

test("other files and extension-less files get none", () => {
  expect(languageIdOf("a.json")).toBeNull()
  expect(languageIdOf("a.md")).toBeNull()
  expect(languageIdOf("Makefile")).toBeNull()
  expect(languageIdOf("ts")).toBeNull()
  expect(languageIdOf("a.constructor")).toBeNull()
})
