import { expect, test } from "vitest"
import { cutText } from "./cut-text.ts"

test("a long text is cut at 2,000 lines, or at 200,000 characters when one line is huge", () => {
  expect(cutText("a\nb\n")).toBeNull()
  expect(cutText("x\n".repeat(2000))).toBeNull()

  const byLines = cutText("x\n".repeat(2500))
  expect(byLines?.shown.split("\n")).toHaveLength(2000)
  expect(byLines?.note).toBe("Showing the first 2,000 of 2,500 lines.")

  const byCharacters = cutText(`ok\n${"x".repeat(20_000_000)}`)
  expect(byCharacters?.shown).toHaveLength(200_000)
  expect(byCharacters?.note).toBe("Showing the first 200,000 of 20,000,003 characters.")
})
