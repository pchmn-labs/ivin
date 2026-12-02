import { describe, expect, it } from "vitest"
import { closeScopeOf } from "./close-scope.ts"

describe("closeScopeOf", () => {
  const tabs = ["a", "b", "c", "d"]

  it("takes every tab for all", () => expect(closeScopeOf(tabs, "all", 1)).toEqual(tabs))
  it("takes every tab but the given one for others", () =>
    expect(closeScopeOf(tabs, "others", 1)).toEqual(["a", "c", "d"]))
  it("takes the tabs before the given one for left", () =>
    expect(closeScopeOf(tabs, "left", 2)).toEqual(["a", "b"]))
  it("takes the tabs after the given one for right", () =>
    expect(closeScopeOf(tabs, "right", 1)).toEqual(["c", "d"]))
  it("takes nothing past either end", () => {
    expect(closeScopeOf(tabs, "left", 0)).toEqual([])
    expect(closeScopeOf(tabs, "right", 3)).toEqual([])
  })
})
