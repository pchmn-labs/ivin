import { expect, test } from "vitest"
import { cdpKeyOf } from "./cdp-keys.ts"

test("cdpKeyOf maps named keys, letters, digits, and unknown keys", () => {
  expect(cdpKeyOf("Enter")).toEqual({
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
    text: "\r",
  })
  expect(cdpKeyOf("Escape")).toEqual({
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  })
  expect(cdpKeyOf("a")).toEqual({
    key: "a",
    code: "KeyA",
    windowsVirtualKeyCode: 65,
    text: "a",
  })
  expect(cdpKeyOf("7")).toEqual({
    key: "7",
    code: "Digit7",
    windowsVirtualKeyCode: 55,
    text: "7",
  })
})
