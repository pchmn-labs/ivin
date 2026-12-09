import { expect, test } from "vitest"
import { windowLayoutFrom } from "./window-layout.ts"

test("the window opens on the layout the settings file names, else on One plane", () => {
  expect(windowLayoutFrom('{\n  // two cards\n  "window": { "layout": "panels", },\n}')).toBe(
    "panels",
  )
  expect(windowLayoutFrom('{ "window": { "layout": "plane" } }')).toBe("plane")
  for (const file of [
    null,
    "{ nope",
    "[]",
    "3",
    '{ "window": 3 }',
    '{ "window": { "layout": "x" } }',
  ]) {
    expect(windowLayoutFrom(file)).toBe("plane")
  }
})
