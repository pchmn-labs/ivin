import { Language, LanguageSupport } from "@codemirror/language"
import type { Extension } from "@codemirror/state"

export const languageIn = (extension: Extension): Language | null => {
  if (extension instanceof Language) return extension
  if (extension instanceof LanguageSupport) return extension.language
  if (Array.isArray(extension)) {
    for (const part of extension) {
      const found = languageIn(part)
      if (found !== null) return found
    }
  }
  return null
}
