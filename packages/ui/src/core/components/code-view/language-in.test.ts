import { describe, expect, it } from "vitest"
import { languageIn } from "./language-in.ts"
import { loadLanguage } from "./languages.ts"

describe("languageIn", () => {
  it("finds the language of every loader, a JSON one wrapped in an array included", async () => {
    for (const load of Object.values(loadLanguage)) {
      const language = languageIn(await load())
      expect(language?.parser.parse("a").length).toBe(1)
    }
  })

  it("is null for an extension without a language", () => {
    expect(languageIn([])).toBeNull()
  })
})
