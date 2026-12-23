import { checkThemeText, type UserTheme } from "@ivin/contracts/theme"
import { Effect, Stream } from "effect"
import { ThemeFiles, type ThemeFileText } from "./theme-files.ts"

const userTheme = ({ id, text }: ThemeFileText): UserTheme => {
  if (text === null)
    return { _tag: "invalid", id, problems: [{ reason: "unreadable", field: null }] }
  const check = checkThemeText(id, text)
  return check.ok
    ? { _tag: "valid", id, theme: check.theme }
    : { _tag: "invalid", id, problems: check.problems }
}

export const watchThemes = Stream.unwrap(
  Effect.gen(function* () {
    const files = yield* ThemeFiles
    return files.contents.pipe(Stream.map((all) => all.map(userTheme)))
  }),
)
