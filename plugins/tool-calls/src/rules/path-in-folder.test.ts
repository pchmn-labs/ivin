import { expect, it } from "vitest"
import { pathInFolder } from "./path-in-folder.ts"

it("cuts the working folder off a path inside it and gives null outside it", () => {
  expect(pathInFolder("/w/p/src/a.ts", "/w/p")).toBe("src/a.ts")
  expect(pathInFolder("/w/p/a.ts", "/w/p/")).toBe("a.ts")
  expect(pathInFolder("/w/pp/a.ts", "/w/p")).toBeNull()
})
