import { describe, expect, it } from "vitest"
import { closeSideOf } from "./close-side.ts"

describe("closeSideOf", () => {
  const tabs = ["a", "b", "c", "d"]

  it("takes every tab for all", () => expect(closeSideOf(tabs, "all", 1)).toEqual(tabs))
  it("takes the tabs before the given one for left", () =>
    expect(closeSideOf(tabs, "left", 2)).toEqual(["a", "b"]))
  it("takes the tabs after the given one for right", () =>
    expect(closeSideOf(tabs, "right", 1)).toEqual(["c", "d"]))
  it("takes nothing past either end", () => {
    expect(closeSideOf(tabs, "left", 0)).toEqual([])
    expect(closeSideOf(tabs, "right", 3)).toEqual([])
  })
})
