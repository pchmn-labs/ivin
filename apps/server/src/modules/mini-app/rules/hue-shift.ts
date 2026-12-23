type Rgb = readonly [number, number, number]

// Above it a colour is a signal (amber, red, a diff or project hue), not a tinted neutral.
const NEUTRAL_MAX_CHROMA = 0.06

// A pale cream moved to blue or teal at its own chroma is a vivid pastel, not a neutral; forest's pale colours are below.
const PALE_LIGHTNESS = 0.8
const PALE_MAX_CHROMA = 0.03

const toLinear = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

const fromLinear = (v: number) => {
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055
  return Math.round(Math.min(1, Math.max(0, c)) * 255)
}

const toOklch = ([r, g, b]: Rgb) => {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { L, C: Math.hypot(a, bb), H: Math.atan2(bb, a) }
}

const fromOklch = (L: number, C: number, H: number): Rgb => {
  const a = C * Math.cos(H)
  const b = C * Math.sin(H)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}

const parseHex = (hex: string): Rgb | null =>
  /^#[0-9a-fA-F]{6}$/.test(hex)
    ? [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
    : null

const toHex = (rgb: Rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`

export const hueOf = (color: string): number | null => {
  const rgb = parseHex(color)
  return rgb === null ? null : toOklch(rgb).H
}

const shift = (rgb: Rgb, hue: number): Rgb | null => {
  const { L, C } = toOklch(rgb)
  // A grey has no hue to move; a saturated colour keeps its own.
  if (C < 0.002 || C > NEUTRAL_MAX_CHROMA) return null
  return fromOklch(L, L > PALE_LIGHTNESS ? Math.min(C, PALE_MAX_CHROMA) : C, hue)
}

const COLOR = /#[0-9a-fA-F]{6}\b|rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/g

// Moves every tinted neutral written in the text to the hue, except the hex colours to keep.
export const shiftNeutrals = (
  text: string,
  hue: number,
  keep: ReadonlySet<string> = new Set(),
): string =>
  text.replace(COLOR, (match, r?: string, g?: string, b?: string, alpha?: string) => {
    if (keep.has(match)) return match
    if (r === undefined || g === undefined || b === undefined) {
      const rgb = parseHex(match)
      const shifted = rgb === null ? null : shift(rgb, hue)
      return shifted === null ? match : toHex(shifted)
    }
    const shifted = shift([Number(r), Number(g), Number(b)], hue)
    if (shifted === null) return match
    return alpha === undefined
      ? `rgb(${shifted.join(", ")})`
      : `rgba(${shifted.join(", ")}, ${alpha})`
  })
