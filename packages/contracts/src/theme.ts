import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { parseJsonc } from "./jsonc.ts"

export const THEME_FORMAT_VERSION = 1
export const DEFAULT_THEME_ID = "forest"
export const BUILTIN_THEME_IDS = [
  "forest",
  "graphite",
  "gruvbox",
  "catppuccin",
  "ayu",
  "terracotta",
] as const

export const themeSchemes = ["dark", "light"] as const
export type ThemeScheme = (typeof themeSchemes)[number]

const REQUIRED_COLORS = ["background", "text", "accent", "attention", "danger"] as const
const COMPUTED_COLORS = [
  "backgroundSubtle",
  "backgroundCard",
  "backgroundRaised",
  "backgroundWindow",
  "textProse",
  "textMuted",
  "textFaint",
  "accentHover",
  "accentContrast",
] as const
// In the order of `--iv-project-hue-0` to `-5`.
export const HUE_NAMES = ["green", "blue", "yellow", "purple", "orange", "teal"] as const

const OPTIONAL_GROUPS = {
  syntax: ["keyword", "string", "comment", "number", "type", "function", "tag", "property"],
  diff: ["added", "deleted"],
  terminal: [
    "black",
    "red",
    "green",
    "yellow",
    "blue",
    "magenta",
    "cyan",
    "white",
    "brightBlack",
    "brightRed",
    "brightGreen",
    "brightYellow",
    "brightBlue",
    "brightMagenta",
    "brightCyan",
    "brightWhite",
  ],
} as const

const required = <Key extends string>(keys: ReadonlyArray<Key>) =>
  Object.fromEntries(keys.map((key) => [key, Schema.String])) as Record<Key, typeof Schema.String>

const optionalColor = Schema.optionalKey(Schema.String)
const optional = <Key extends string>(keys: ReadonlyArray<Key>) =>
  Object.fromEntries(keys.map((key) => [key, optionalColor])) as Record<Key, typeof optionalColor>

export const ThemeVariant = Schema.Struct({
  ...required(REQUIRED_COLORS),
  ...optional(COMPUTED_COLORS),
  hues: Schema.Struct(required(HUE_NAMES)),
  syntax: Schema.optionalKey(Schema.Struct(optional(OPTIONAL_GROUPS.syntax))),
  diff: Schema.optionalKey(Schema.Struct(optional(OPTIONAL_GROUPS.diff))),
  terminal: Schema.optionalKey(Schema.Struct(optional(OPTIONAL_GROUPS.terminal))),
})
export type ThemeVariant = typeof ThemeVariant.Type

export const ThemeFile = Schema.Struct({
  formatVersion: Schema.Literal(THEME_FORMAT_VERSION),
  name: Schema.String,
  dark: Schema.optionalKey(ThemeVariant),
  light: Schema.optionalKey(ThemeVariant),
})
export type ThemeFile = typeof ThemeFile.Type

export const ThemeProblem = Schema.Struct({
  reason: Schema.Literals([
    "unreadable",
    "notJson",
    "builtinId",
    "newerFormat",
    "noVariant",
    "missingField",
    "unknownField",
    "invalidField",
  ]),
  // The dotted path of the field, such as "dark.hues.green"; null when the problem is the whole file's.
  field: Schema.NullOr(Schema.String),
  expected: Schema.optionalKey(Schema.Literals(["color", "name", "object", "formatVersion"])),
})
export type ThemeProblem = typeof ThemeProblem.Type

export type ThemeCheck =
  | { readonly ok: true; readonly theme: ThemeFile }
  | { readonly ok: false; readonly problems: ReadonlyArray<ThemeProblem> }

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isColor = (value: unknown) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)

type Fields = Record<string, (value: unknown, path: string) => ReadonlyArray<ThemeProblem>>

const invalid = (field: string, expected: NonNullable<ThemeProblem["expected"]>) => [
  { reason: "invalidField", field, expected } as const,
]

const color: Fields[string] = (value, path) => (isColor(value) ? [] : invalid(path, "color"))

const objectOf =
  (needed: Fields, others: Fields = {}): Fields[string] =>
  (value, path) => {
    if (!isObject(value)) return invalid(path, "object")
    const at = (key: string) => (path === "" ? key : `${path}.${key}`)
    const known = { ...needed, ...others }
    return [
      ...Object.keys(needed)
        .filter((key) => value[key] === undefined)
        .map((key) => ({ reason: "missingField", field: at(key) }) as const),
      ...Object.entries(value).flatMap(([key, field]): ReadonlyArray<ThemeProblem> => {
        if (!Object.hasOwn(known, key)) return [{ reason: "unknownField", field: at(key) }]
        return field === undefined ? [] : known[key]!(field, at(key))
      }),
    ]
  }

const colors = (keys: ReadonlyArray<string>): Fields =>
  Object.fromEntries(keys.map((key) => [key, color]))

const variant = objectOf(
  { ...colors(REQUIRED_COLORS), hues: objectOf(colors(HUE_NAMES)) },
  {
    ...colors(COMPUTED_COLORS),
    syntax: objectOf({}, colors(OPTIONAL_GROUPS.syntax)),
    diff: objectOf({}, colors(OPTIONAL_GROUPS.diff)),
    terminal: objectOf({}, colors(OPTIONAL_GROUPS.terminal)),
  },
)

const file = objectOf(
  {
    formatVersion: (value, path) =>
      value === THEME_FORMAT_VERSION ? [] : invalid(path, "formatVersion"),
    name: (value, path) =>
      typeof value === "string" && value.trim() !== "" ? [] : invalid(path, "name"),
  },
  { dark: variant, light: variant },
)

export const checkTheme = (value: unknown): ThemeCheck => {
  if (!isObject(value)) return { ok: false, problems: [{ reason: "notJson", field: null }] }
  const version = value["formatVersion"]
  // Its other fields may follow rules this version of ivin does not know.
  if (typeof version === "number" && version > THEME_FORMAT_VERSION)
    return { ok: false, problems: [{ reason: "newerFormat", field: "formatVersion" }] }
  const problems = [
    ...file(value, ""),
    ...(value["dark"] === undefined && value["light"] === undefined
      ? [{ reason: "noVariant", field: null } as const]
      : []),
  ]
  return problems.length > 0
    ? { ok: false, problems }
    : { ok: true, theme: value as unknown as ThemeFile }
}

export const checkThemeText = (id: string, text: string): ThemeCheck => {
  if ((BUILTIN_THEME_IDS as ReadonlyArray<string>).includes(id))
    return { ok: false, problems: [{ reason: "builtinId", field: null }] }
  const parsed = parseJsonc(text)
  return parsed.ok
    ? checkTheme(parsed.value)
    : { ok: false, problems: [{ reason: "notJson", field: null }] }
}

const EXPECTED_TEXT = {
  color: 'a colour written "#rrggbb"',
  name: "a text that is not empty",
  object: "an object",
  formatVersion: `the number ${THEME_FORMAT_VERSION}`,
} as const

export const themeProblemMessage = ({ reason, field, expected }: ThemeProblem): string => {
  switch (reason) {
    case "unreadable":
      return "ivin could not read the file."
    case "notJson":
      return "The file does not hold a JSON object."
    case "builtinId":
      return "A theme that ships with ivin has this name: rename the file."
    case "newerFormat":
      return "The file is made for a newer version of ivin."
    case "noVariant":
      return "The file has neither a dark nor a light variant."
    case "missingField":
      return `${field} is missing.`
    case "unknownField":
      return `${field} is not a field of a theme.`
    case "invalidField":
      return `${field} takes ${EXPECTED_TEXT[expected ?? "color"]}.`
  }
}

// A file of `~/.ivin/themes/`, whose id is its name without `.json`.
export const UserTheme = Schema.Union([
  Schema.TaggedStruct("valid", { id: Schema.String, theme: ThemeFile }),
  Schema.TaggedStruct("invalid", { id: Schema.String, problems: Schema.Array(ThemeProblem) }),
])
export type UserTheme = typeof UserTheme.Type

export const ThemeRpcs = RpcGroup.make(
  Rpc.make("theme.watch", { success: Schema.Array(UserTheme), stream: true }),
)
