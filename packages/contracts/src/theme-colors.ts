import { HUE_NAMES, type ThemeScheme, type ThemeVariant } from "./theme.ts"

type Rgb = readonly [number, number, number]

const rgbOf = (hex: string): Rgb => {
  const value = parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

export const mix = (over: string, base: string, share: number): string => {
  const [a, b] = [rgbOf(over), rgbOf(base)]
  const mixed = a.map((channel, i) => Math.round(channel * share + b[i]! * (1 - share)))
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`
}

// Not `#rrggbbaa`: a mini-app's accent moves the hue of the neutrals written as `#rrggbb` or `rgba()`.
const alpha = (hex: string, share: number) => `rgba(${rgbOf(hex).join(", ")}, ${share})`

const luminance = (hex: string) => {
  const [r, g, b] = rgbOf(hex).map((channel) => {
    const v = channel / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as unknown as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// The WCAG contrast ratio, from 1 to 21.
export const contrastOf = (a: string, b: string): number => {
  const [low, high] = [luminance(a), luminance(b)].toSorted((x, y) => x - y) as [number, number]
  return (high + 0.05) / (low + 0.05)
}

export const MIN_CONTRAST = 4.5

const mostReadable = (ground: string, inks: readonly [string, string]) =>
  contrastOf(inks[0], ground) >= contrastOf(inks[1], ground) ? inks[0] : inks[1]

// The text dimmed by `share`, or by less when it would be hard to read on one of the grounds.
const dimmed = (
  text: string,
  share: number,
  background: string,
  grounds: ReadonlyArray<string>,
) => {
  for (let left = share; left > 0; left -= 0.02) {
    const color = mix(background, text, left)
    if (grounds.every((ground) => contrastOf(color, ground) >= MIN_CONTRAST)) return color
  }
  return text
}

type FullVariant = ThemeVariant &
  Required<
    Pick<
      ThemeVariant,
      | "backgroundSubtle"
      | "backgroundCard"
      | "backgroundRaised"
      | "backgroundWindow"
      | "textProse"
      | "textMuted"
      | "textFaint"
      | "accentHover"
      | "accentContrast"
    >
  >

export const completeVariant = (scheme: ThemeScheme, variant: ThemeVariant): FullVariant => {
  const { background, text, accent } = variant
  const dark = scheme === "dark"
  const backgroundSubtle =
    variant.backgroundSubtle ??
    (dark ? mix("#000000", background, 0.35) : mix(text, background, 0.03))
  const backgrounds = {
    backgroundSubtle,
    backgroundCard:
      variant.backgroundCard ?? (dark ? backgroundSubtle : mix(text, background, 0.05)),
    backgroundRaised:
      variant.backgroundRaised ??
      (dark ? mix(text, background, 0.05) : mix("#ffffff", background, 0.5)),
    backgroundWindow:
      variant.backgroundWindow ??
      (dark ? mix("#000000", background, 0.6) : mix(text, background, 0.1)),
  }
  const { backgroundWindow: _nothingWrittenOnIt, ...written } = backgrounds
  const grounds = [background, ...Object.values(written)]
  return {
    ...variant,
    ...backgrounds,
    textProse: variant.textProse ?? (dark ? dimmed(text, 0.12, background, grounds) : text),
    textMuted: variant.textMuted ?? dimmed(text, 0.3, background, grounds),
    textFaint: variant.textFaint ?? dimmed(text, 0.45, background, grounds),
    accentHover:
      variant.accentHover ?? (dark ? mix("#ffffff", accent, 0.2) : mix("#000000", accent, 0.15)),
    accentContrast:
      variant.accentContrast ?? mostReadable(accent, [mix("#000000", accent, 0.85), "#ffffff"]),
  }
}

const named = (prefix: string, colors: Readonly<Record<string, string>> = {}) =>
  Object.fromEntries(
    Object.entries(colors).map(([key, color]) => [
      `${prefix}${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
      color,
    ]),
  )

// Under it, the selected tab is hard to tell from the tab bar.
const MIN_TAB_CONTRAST = 1.19

const barIsLighter = (v: FullVariant) => luminance(v.backgroundCard) > luminance(v.background)

const selectedTab = (v: FullVariant) => {
  const ground = barIsLighter(v) ? v.backgroundCard : v.background
  const fill = (percent: number) => mix(v.text, ground, percent / 100)
  let percent = 6
  while (percent < 50 && contrastOf(fill(percent), v.backgroundCard) < MIN_TAB_CONTRAST) percent++
  return fill(percent)
}

const darkTokens = (v: FullVariant): Record<string, string> => {
  // Cards darker than the ground around them stand out without a bright edge.
  const strength = barIsLighter(v) ? 0.6 : 1
  const edge = (share: number) => alpha(v.text, Number((share * strength).toFixed(3)))
  return {
    "--iv-tab-selected-bg": selectedTab(v),
    "--iv-danger-subtle": alpha(v.danger, 0.14),
    "--iv-backdrop": alpha(v.backgroundWindow, 0.5),
    "--iv-border": edge(0.08),
    "--iv-border-strong": edge(0.15),
    "--iv-agent-cursor": mix("#000000", v.accent, 0.3),
    "--iv-relief-primary": `inset 0 1px 0 rgba(255, 255, 255, 0.25), inset 0 -1px 0 ${alpha(v.accentContrast, 0.14)}, 0 1px 1px rgba(0, 0, 0, 0.4)`,
    "--iv-relief-primary-press": `inset 0 1px 2px ${alpha(v.accentContrast, 0.3)}`,
    "--iv-relief-edge-top": edge(0.18),
    "--iv-relief-edge-side": edge(0.11),
    "--iv-relief-edge-bottom": edge(0.07),
    "--iv-relief-tab-edge-top": edge(0.14),
    "--iv-relief-tab-edge-side": edge(0.07),
    "--iv-relief-tab-edge-bottom": edge(0.03),
    "--iv-relief-border-lit-top": edge(0.16),
    "--iv-relief-border-lit-side": edge(0.09),
    "--iv-relief-border-lit-bottom": edge(0.05),
    "--iv-relief-border-strong-lit-top": edge(0.18),
    "--iv-relief-border-strong-lit-side": edge(0.12),
    "--iv-relief-border-strong-lit-bottom": edge(0.08),
    "--iv-relief-switch-thumb-bg": mix("#ffffff", v.text, 0.2),
  }
}

const lightTokens = (v: FullVariant): Record<string, string> => {
  const shade = mix("#000000", v.text, 0.4)
  return {
    "--iv-bg-hover": alpha(v.text, 0.05),
    "--iv-bg-active": alpha(v.text, 0.09),
    "--iv-danger-subtle": alpha(v.danger, 0.1),
    "--iv-backdrop": alpha(shade, 0.32),
    "--iv-border": alpha(v.text, 0.12),
    "--iv-border-strong": alpha(v.text, 0.2),
    "--iv-agent-cursor": mix("#ffffff", v.accent, 0.2),
    "--iv-shadow-overlay": `0 8px 24px ${alpha(shade, 0.14)}, 0 2px 6px ${alpha(shade, 0.08)}`,
    "--iv-relief-control": `inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 1px 1px ${alpha(shade, 0.09)}`,
    "--iv-relief-control-press": `inset 0 1px 1px ${alpha(shade, 0.08)}`,
    "--iv-relief-primary": `inset 0 1px 0 color-mix(in srgb, var(--iv-accent), white 18%), inset 0 -1px 0 rgba(0, 0, 0, 0.12), 0 1px 2px ${alpha(shade, 0.18)}`,
    "--iv-relief-segment": `0 1px 1px ${alpha(shade, 0.1)}, 0 0 0 0.5px ${alpha(shade, 0.08)}`,
    "--iv-relief-field": `inset 0 1px 1px ${alpha(shade, 0.06)}`,
    "--iv-relief-surface": `inset 0 1px 0 rgba(255, 255, 255, 0.7), 0 1px 1px ${alpha(shade, 0.04)}, 0 6px 10px -6px ${alpha(shade, 0.07)}`,
    "--iv-relief-panel": `0 1px 0 ${alpha(shade, 0.1)}, 0 6px 14px -8px ${alpha(shade, 0.14)}`,
    "--iv-relief-switch-track": `inset 0 1px 2px ${alpha(shade, 0.16)}`,
    "--iv-relief-switch-thumb": `0 1px 2px ${alpha(shade, 0.25)}, 0 0 0 0.5px ${alpha(shade, 0.14)}`,
  }
}

// A token that is absent keeps the formula tokens.css gives it, which reads the tokens set here.
export const themeTokens = (scheme: ThemeScheme, variant: ThemeVariant): Record<string, string> => {
  const v = completeVariant(scheme, variant)
  const dark = scheme === "dark"
  return {
    "--iv-bg": v.background,
    "--iv-bg-subtle": v.backgroundSubtle,
    "--iv-bg-card": v.backgroundCard,
    "--iv-bg-raised": v.backgroundRaised,
    "--iv-bg-window": v.backgroundWindow,
    "--iv-text": v.text,
    "--iv-text-prose": v.textProse,
    "--iv-text-muted": v.textMuted,
    "--iv-text-faint": v.textFaint,
    "--iv-accent": v.accent,
    "--iv-accent-hover": v.accentHover,
    "--iv-accent-contrast": v.accentContrast,
    "--iv-focus-ring": v.accent,
    "--iv-attention": v.attention,
    "--iv-danger": v.danger,
    "--iv-diff-added-hue": v.diff?.added ?? v.hues.green,
    "--iv-diff-deleted-hue": v.diff?.deleted ?? v.danger,
    ...Object.fromEntries(
      HUE_NAMES.flatMap((name, i) => {
        const hue = v.hues[name]
        return [
          [`--iv-project-hue-${i}`, hue],
          [
            `--iv-project-hue-${i}-hover`,
            dark ? mix("#ffffff", hue, 0.25) : mix("#000000", hue, 0.18),
          ],
          [
            `--iv-project-hue-${i}-contrast`,
            mostReadable(hue, [mix("#000000", hue, 0.85), "#ffffff"]),
          ],
        ]
      }),
    ),
    ...(dark ? darkTokens(v) : lightTokens(v)),
    ...named("--iv-syntax-", v.syntax),
    // tokens.css gives it forest's accent, which is green; another theme's may be any colour.
    "--iv-terminal-bright-green": "var(--iv-project-hue-0-hover)",
    ...named("--iv-terminal-", v.terminal),
  }
}

export interface LowContrast {
  // The dotted path of the text's colour in the variant, such as "syntax.comment".
  readonly text: string
  readonly ground: string
  readonly contrast: number
}

// `backgroundWindow` is left out: nothing is written on it.
const GROUNDS = ["background", "backgroundSubtle", "backgroundCard", "backgroundRaised"] as const
const CODE_GROUNDS = ["background", "backgroundSubtle", "backgroundCard"] as const

// The terminal is left out: it raises the contrast of its own text to the same minimum.
export const lowContrasts = (
  scheme: ThemeScheme,
  variant: ThemeVariant,
): ReadonlyArray<LowContrast> => {
  const v = completeVariant(scheme, variant)
  const pairs: Array<readonly [string, string, string, string]> = []
  const add = (text: string, color: string, grounds: ReadonlyArray<(typeof GROUNDS)[number]>) => {
    for (const ground of grounds) pairs.push([text, color, ground, v[ground]])
  }
  for (const key of ["text", "textProse", "textMuted", "textFaint"] as const)
    add(key, v[key], GROUNDS)
  for (const key of ["accent", "attention", "danger"] as const) add(key, v[key], GROUNDS)
  for (const [key, color] of Object.entries(v.hues)) add(`hues.${key}`, color, CODE_GROUNDS)
  for (const [key, color] of Object.entries(v.syntax ?? {}))
    add(`syntax.${key}`, color, CODE_GROUNDS)
  for (const ground of ["accent", "accentHover"] as const)
    pairs.push(["accentContrast", v.accentContrast, ground, v[ground]])
  return pairs
    .map(([text, color, ground, under]) => ({ text, ground, contrast: contrastOf(color, under) }))
    .filter(({ contrast }) => contrast < MIN_CONTRAST)
}
