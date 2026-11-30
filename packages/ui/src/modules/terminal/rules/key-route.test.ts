import { expect, test } from "vitest"
import { routeKey } from "./key-route.ts"

const key = (key: string, mods: { metaKey?: boolean; ctrlKey?: boolean } = {}) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  ...mods,
})

test("a bound chord with a modifier goes to the window", () => {
  expect(routeKey(key("f", { metaKey: true }), true, false)).toBe("app")
})

test("a bound key with no modifier stays with the shell", () => {
  expect(routeKey(key("Escape"), true, false)).toBe("terminal")
})

test("an unbound chord stays with the shell", () => {
  expect(routeKey(key("c", { ctrlKey: true }), false, false)).toBe("terminal")
})

test("Enter is handled apart while the shell is not running", () => {
  expect(routeKey(key("Enter"), false, true)).toBe("handled")
})
