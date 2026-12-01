import { describe, expect, it } from "vitest"
import { adjacentFile } from "./adjacent-file.ts"

const files = ["a.ts", "b.ts", "c.ts"]

describe("adjacentFile", () => {
  it("moves to the next or the previous file", () => {
    expect(adjacentFile(files, "b.ts", 1)).toBe("c.ts")
    expect(adjacentFile(files, "b.ts", -1)).toBe("a.ts")
  })

  it("stops at the last and the first file, without wrapping around", () => {
    expect(adjacentFile(files, "c.ts", 1)).toBeNull()
    expect(adjacentFile(files, "a.ts", -1)).toBeNull()
  })

  it("goes nowhere from a file that is not in the list", () => {
    expect(adjacentFile(files, "z.ts", 1)).toBeNull()
  })
})
