import { expect, test } from "vitest"
import { declaresTypeScript } from "./tsgo-packages.ts"

test("typescript or the native preview in any dependency section counts as declared", () => {
  expect(declaresTypeScript({ devDependencies: { typescript: "^5.0.0" } })).toBe(true)
  expect(declaresTypeScript({ peerDependencies: { "@typescript/native-preview": "*" } })).toBe(true)
  expect(declaresTypeScript({ dependencies: { react: "1" } })).toBe(false)
  expect(declaresTypeScript(null)).toBe(false)
})
