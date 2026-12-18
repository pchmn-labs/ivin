import { expect, test } from "vitest"
import { parseStoredBounds, placeWindow } from "./mini-app-window-bounds.ts"

const laptop = { x: 0, y: 25, width: 1440, height: 875 }
const external = { x: 1440, y: 0, width: 2560, height: 1440 }

test("a window opens where it was left while that place is on a screen", () => {
  const onExternal = { x: 2000, y: 300, width: 800, height: 600 }
  expect(placeWindow(onExternal, [laptop, external])).toEqual(onExternal)
})

test("a window left on a screen that is gone opens centred on the primary screen, at its size", () => {
  expect(placeWindow({ x: 2000, y: 300, width: 800, height: 600 }, [laptop])).toEqual({
    x: 320,
    y: 163,
    width: 800,
    height: 600,
  })
})

test("a window partly off its screen comes back whole on the screen it overlaps most", () => {
  expect(placeWindow({ x: 1300, y: 800, width: 600, height: 400 }, [laptop, external])).toEqual({
    x: 1440,
    y: 800,
    width: 600,
    height: 400,
  })
  expect(placeWindow({ x: -200, y: -100, width: 600, height: 400 }, [laptop])).toEqual({
    x: 0,
    y: 25,
    width: 600,
    height: 400,
  })
})

test("a window larger than its screen shrinks to it", () => {
  expect(placeWindow({ x: 0, y: 0, width: 3000, height: 2000 }, [laptop])).toEqual(laptop)
})

test("a window with no stored place opens centred at the default size", () => {
  expect(placeWindow(undefined, [laptop])).toEqual({ x: 240, y: 143, width: 960, height: 640 })
  expect(placeWindow({ x: 0, y: 0, width: 0, height: 10 }, [laptop])).toEqual({
    x: 240,
    y: 143,
    width: 960,
    height: 640,
  })
})

test("the stored file keeps only bounds", () => {
  expect(
    parseStoredBounds(
      JSON.stringify({ a: { x: 1, y: 2, width: 3, height: 4 }, b: { x: "1" }, c: 3 }),
    ),
  ).toEqual({ a: { x: 1, y: 2, width: 3, height: 4 } })
  for (const text of [null, "{ nope", "[]", "3"]) expect(parseStoredBounds(text)).toEqual({})
})
