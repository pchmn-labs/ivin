import type { MiniAppTheme } from "@ivin/contracts/mini-app"

export const readThemeTokens = (): Record<string, string> => {
  const style = getComputedStyle(document.documentElement)
  const tokens: Record<string, string> = {}
  for (const name of style) {
    if (name.startsWith("--iv-")) tokens[name] = style.getPropertyValue(name).trim()
  }
  return tokens
}

export const readTheme = (
  surface: MiniAppTheme["surface"],
  colorScheme: MiniAppTheme["colorScheme"],
): MiniAppTheme => ({ tokens: readThemeTokens(), surface, colorScheme })
