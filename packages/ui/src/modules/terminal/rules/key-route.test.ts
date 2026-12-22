import { expect, test } from "vitest"
import { routeKey } from "./key-route.ts"

const key = (
  key: string,
  mods: {
    metaKey?: boolean
    ctrlKey?: boolean
    shiftKey?: boolean
    altKey?: boolean
    isComposing?: boolean
  } = {},
) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  isComposing: false,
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

test("a bound Ctrl+letter stays with the shell, which reads it as a control character", () => {
  expect(routeKey(key("w", { ctrlKey: true }), true, false)).toBe("terminal")
})

test("a bound Ctrl chord with Shift goes to the window", () => {
  expect(routeKey(key("F", { ctrlKey: true, shiftKey: true }), true, false)).toBe("app")
})

test("Enter is handled apart while the shell is not running", () => {
  expect(routeKey(key("Enter"), false, true)).toBe("handled")
})

test("Shift+Enter breaks the line", () => {
  expect(routeKey(key("Enter", { shiftKey: true }), false, false)).toBe("newline")
})

test("Shift+Enter stays with the terminal while an input method composes", () => {
  expect(routeKey(key("Enter", { shiftKey: true, isComposing: true }), false, false)).toBe(
    "terminal",
  )
})

test("Shift+Enter is handled apart while the shell is not running", () => {
  expect(routeKey(key("Enter", { shiftKey: true }), false, true)).toBe("handled")
})

test("Enter alone, or with another modifier, stays with the shell", () => {
  expect(routeKey(key("Enter"), false, false)).toBe("terminal")
  expect(routeKey(key("Enter", { shiftKey: true, altKey: true }), false, false)).toBe("terminal")
})
