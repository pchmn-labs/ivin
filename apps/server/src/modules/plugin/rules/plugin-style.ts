// What `ivin plugin check` refuses in a plugin's stylesheet: a value the theme's `--iv-` variables
// should give (colors, fonts, shadows), and anything that reaches outside the file.

const COLOR_FUNCTION =
  /(^|[^\w-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i
const HEX = /(^|[^\w-])#[0-9a-f]{3,8}\b/i

// Keywords a color property may hold that are not colors.
const NOT_COLORS = new Set([
  "transparent",
  "currentcolor",
  "inherit",
  "initial",
  "unset",
  "revert",
  "revert-layer",
  "none",
  "auto",
  "solid",
  "dashed",
  "dotted",
  "double",
  "groove",
  "ridge",
  "inset",
  "outset",
  "hidden",
  "thin",
  "medium",
  "thick",
  "no-repeat",
  "repeat",
  "center",
  "top",
  "bottom",
  "left",
  "right",
  "cover",
  "contain",
  "padding-box",
  "border-box",
  "content-box",
  "fixed",
  "scroll",
  "local",
])

const COLOR_PROPERTIES =
  /^(color|background(-color)?|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?|outline(-color)?|text-decoration(-color)?|caret-color|accent-color|column-rule(-color)?|fill|stroke|scrollbar-color|-webkit-text-fill-color|text-emphasis(-color)?|stop-color|flood-color|lighting-color)$/

const SHADOW_PROPERTIES = new Set(["box-shadow", "text-shadow"])
const FONT_PROPERTIES = new Set(["font", "font-family"])

const lineOf = (css: string, index: number) => css.slice(0, index).split("\n").length

const withoutComments = (css: string) => css.replaceAll(/\/\*[\s\S]*?\*\//g, blank)

// Comments become spaces of the same lines, so the lines reported stay the file's.
const blank = (comment: string) => comment.replaceAll(/[^\n]/g, " ")

// Each `name: value` of the stylesheet, nested rules included, with the line it starts on.
const declarations = (css: string) => {
  const found: Array<{ property: string; value: string; line: number }> = []
  const pattern = /(^|[{;])\s*(--[\w-]+|[a-z-]+)\s*:([^;{}]*)(?=[;}])/gi
  for (const match of css.matchAll(pattern)) {
    const start = match.index + match[0].indexOf(match[2]!, match[1]!.length)
    found.push({
      property: match[2]!.toLowerCase(),
      value: match[3]!.trim(),
      line: lineOf(css, start),
    })
  }
  return found
}

const withoutVariables = (value: string) => value.replaceAll(/var\(\s*--iv-[\w-]+\s*\)/g, " ")

const hasRawColor = (value: string) => {
  const rest = withoutVariables(value)
  if (HEX.test(rest) || COLOR_FUNCTION.test(rest)) return true
  return rest
    .replaceAll(/\b(calc|min|max|clamp|url|linear-gradient|radial-gradient)\(/gi, " ")
    .split(/[\s,()/]+/)
    .some((word) => /^[a-z][a-z-]*$/i.test(word) && !NOT_COLORS.has(word.toLowerCase()))
}

// Only `--iv-` variables, or a keyword that gives none of its own.
const isOnlyVariables = (value: string) =>
  /^(none|inherit|initial|unset|revert)$/i.test(value) ||
  withoutVariables(value).trim().replaceAll(",", "") === ""

export const styleProblems = (file: string, text: string): ReadonlyArray<string> => {
  const css = withoutComments(text)
  const problems: string[] = []
  const at = (line: number, message: string) => problems.push(`${file}:${line}: ${message}`)
  for (const match of css.matchAll(/@import\b/gi)) {
    at(lineOf(css, match.index), "@import is not allowed: keep the stylesheet in one file.")
  }
  for (const match of css.matchAll(/\burl\(/gi)) {
    at(lineOf(css, match.index), "url() is not allowed: draw with the host's components and icons.")
  }
  for (const { property, value, line } of declarations(css)) {
    if (property.startsWith("--")) {
      if (HEX.test(withoutVariables(value)) || COLOR_FUNCTION.test(withoutVariables(value)))
        at(line, `${property} holds a raw color: use a --iv- variable.`)
    } else if (FONT_PROPERTIES.has(property)) {
      if (!isOnlyVariables(value)) at(line, `${property} must come from a --iv- variable.`)
    } else if (SHADOW_PROPERTIES.has(property)) {
      if (!isOnlyVariables(value)) at(line, `${property} must be none or a --iv- variable.`)
    } else if (COLOR_PROPERTIES.test(property) && hasRawColor(value)) {
      at(line, `${property} holds a raw color: use a --iv- variable.`)
    }
  }
  return problems
}
