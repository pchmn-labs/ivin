import { builtinThemes, type BuiltinThemeId } from "@ivin/contracts/builtin-themes"
import type { Settings } from "@ivin/contracts/setting"
import {
  BUILTIN_THEME_IDS,
  DEFAULT_THEME_ID,
  themeProblemMessage,
  themeSchemes,
  type ThemeScheme,
  type ThemeVariant,
  type UserTheme,
} from "@ivin/contracts/theme"
import { themeTokens } from "@ivin/contracts/theme-colors"

type ChosenIds = Pick<Settings["window"], "darkTheme" | "lightTheme">

export interface ThemeChoice {
  readonly value: string
  readonly label: string
}

const THEMES_FOLDER = "~/.ivin/themes"

const idFor = (chosen: ChosenIds, scheme: ThemeScheme) =>
  scheme === "dark" ? chosen.darkTheme : chosen.lightTheme

const isBuiltin = (id: string): id is BuiltinThemeId =>
  (BUILTIN_THEME_IDS as ReadonlyArray<string>).includes(id)

const themeOf = (id: string, user: ReadonlyArray<UserTheme>) => {
  if (isBuiltin(id)) return builtinThemes[id]
  const found = user.find((theme) => theme.id === id)
  return found?._tag === "valid" ? found.theme : undefined
}

export const themeChoices = (
  scheme: ThemeScheme,
  user: ReadonlyArray<UserTheme>,
): ReadonlyArray<ThemeChoice> => {
  const all = [
    ...BUILTIN_THEME_IDS.map((id) => ({ id, theme: builtinThemes[id] })),
    ...user.flatMap((theme) => (theme._tag === "valid" ? [theme] : [])),
  ].filter(({ theme }) => theme[scheme] !== undefined)
  return all.map(({ id, theme: { name } }) => ({
    value: id,
    label: all.some((other) => other.id !== id && other.theme.name === name)
      ? `${name} (${id})`
      : name,
  }))
}

// Null keeps the values of tokens.css, which are forest's.
const variantFor = (
  chosen: ChosenIds,
  scheme: ThemeScheme,
  user: ReadonlyArray<UserTheme>,
): ThemeVariant | null => {
  const id = idFor(chosen, scheme)
  return id === DEFAULT_THEME_ID ? null : (themeOf(id, user)?.[scheme] ?? null)
}

// `:root` twice, to win over the selectors of tokens.css wherever its stylesheet loads; `data-theme` still forces forest.
export const themesCss = (chosen: ChosenIds, user: ReadonlyArray<UserTheme>): string =>
  themeSchemes
    .flatMap((scheme) => {
      const variant = variantFor(chosen, scheme, user)
      if (variant === null) return []
      const tokens = Object.entries(themeTokens(scheme, variant))
        .map(([name, value]) => `${name}:${value}`)
        .join(";")
      return [`@media (prefers-color-scheme: ${scheme}){:root:root:not([data-theme]){${tokens}}}`]
    })
    .join("\n")

export const themeMessages = (
  chosen: ChosenIds,
  user: ReadonlyArray<UserTheme>,
): ReadonlyArray<string> => {
  const files = user.flatMap((theme) =>
    theme._tag === "invalid"
      ? [`${THEMES_FOLDER}/${theme.id}.json: ${theme.problems.map(themeProblemMessage).join(" ")}`]
      : [],
  )
  const choices = themeSchemes.flatMap((scheme) => {
    const id = idFor(chosen, scheme)
    const path = `window.${scheme}Theme`
    const theme = themeOf(id, user)
    if (theme?.[scheme] !== undefined) return []
    const used = `ivin uses Forest for ${path}`
    if (theme !== undefined) return [`${used}: the theme "${id}" has no ${scheme} variant.`]
    return user.some((one) => one.id === id)
      ? [`${used} until ${THEMES_FOLDER}/${id}.json is valid.`]
      : [`${used}: there is no ${THEMES_FOLDER}/${id}.json.`]
  })
  return [...files, ...choices]
}
