import { Schema } from "effect"
import { HUE_NAMES, type ThemeScheme } from "./theme.ts"

export const Drawing = Schema.Struct({
  title: Schema.String,
  // A whole HTML document with what could run, load or navigate already taken out.
  html: Schema.String,
})
export type Drawing = typeof Drawing.Type

export const DRAWING_LIMITS = { title: 80, html: 200_000 } as const

// The width of a transcript's text at its widest.
export const DRAWING_WIDTH = 880
// A taller drawing scrolls in the transcript, and its picture stops there.
export const DRAWING_MAX_HEIGHT = 1600

export class DrawingRefused extends Schema.TaggedError<DrawingRefused>()("DrawingRefused", {
  problem: Schema.String,
}) {}

export const ShownDrawing = Schema.Struct({
  // A PNG in base64; null when ivin runs with no window to draw it in.
  picture: Schema.NullOr(Schema.String),
  // The drawing as a web page of its own.
  page: Schema.String,
})
export type ShownDrawing = typeof ShownDrawing.Type

const VARIABLES: Readonly<Record<string, string>> = {
  "--bg": "--iv-bg",
  "--bg-card": "--iv-bg-card",
  "--bg-raised": "--iv-bg-raised",
  "--text": "--iv-text",
  "--text-muted": "--iv-text-muted",
  "--border": "--iv-border",
  "--accent": "--iv-accent",
  "--accent-contrast": "--iv-accent-contrast",
  "--attention": "--iv-attention",
  "--danger": "--iv-danger",
  ...Object.fromEntries(HUE_NAMES.map((hue, i) => [`--${hue}`, `--iv-project-hue-${i}`])),
}
export const DRAWING_VARIABLES = Object.keys(VARIABLES)

export interface DrawingTheme {
  readonly scheme: ThemeScheme
  // The theme's value for one of the window's `--iv-` variables.
  readonly valueOf: (token: string) => string
}

const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")

const POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'"

// `ground`: false lets the transcript show behind a drawing that sets no background.
export const drawingPage = (
  { title, html }: Drawing,
  { scheme, valueOf }: DrawingTheme,
  ground: boolean,
): string => {
  const variables = Object.entries(VARIABLES).map(([name, token]) => `${name}:${valueOf(token)}`)
  // The drawing's own <html> comes after: the browser keeps this head and adds the rest to it.
  return `<!doctype html>
<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:${scheme};${variables.join(";")}}*,::before,::after{box-sizing:border-box}body{margin:0;color:var(--text);font:14px/1.5 system-ui,sans-serif;${ground ? "background:var(--bg)" : ""}}
@media(prefers-reduced-motion:reduce){*,::before,::after{animation-delay:0s!important;animation-duration:1ms!important;animation-iteration-count:1!important;transition:none!important}}
[data-paused] *,[data-paused] ::before,[data-paused] ::after{animation-play-state:paused!important}</style>
${html}
`
}
