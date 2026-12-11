export interface Platform {
  readonly mac: boolean
}

interface Chord {
  readonly ctrl: boolean
  readonly alt: boolean
  readonly shift: boolean
  readonly meta: boolean
  readonly key: string
}

export interface PressedKey {
  readonly key: string
  readonly code: string
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
}

const KEY_ALIASES: Readonly<Record<string, string>> = {
  esc: "escape",
  return: "enter",
  " ": "space",
  up: "arrowup",
  down: "arrowdown",
  left: "arrowleft",
  right: "arrowright",
  del: "delete",
}

const canonicalKey = (key: string) => {
  const lower = key.toLowerCase()
  return KEY_ALIASES[lower] ?? lower
}

const serialize = ({ ctrl, alt, shift, meta, key }: Chord) =>
  [ctrl && "ctrl", alt && "alt", shift && "shift", meta && "meta", key].filter(Boolean).join("+")

const parse = (text: string, { mac }: Platform): Chord | null => {
  const trimmed = text.trim()
  if (trimmed === "" || /\s/.test(trimmed)) return null
  // "mod++" binds the plus key.
  const parts = trimmed.endsWith("++")
    ? [...trimmed.slice(0, -2).split("+"), "+"]
    : trimmed.split("+")
  const key = parts.pop()
  if (key === undefined || key === "") return null
  const chord = { ctrl: false, alt: false, shift: false, meta: false, key: canonicalKey(key) }
  for (const part of parts) {
    switch (part.toLowerCase()) {
      case "mod":
        if (mac) chord.meta = true
        else chord.ctrl = true
        break
      case "ctrl":
      case "control":
        chord.ctrl = true
        break
      case "alt":
      case "option":
        chord.alt = true
        break
      case "shift":
        chord.shift = true
        break
      case "cmd":
      case "meta":
      case "super":
        chord.meta = true
        break
      default:
        return null
    }
  }
  return chord
}

// The form two keys share when they are the same key; null for a key the app cannot match.
export const normalizeKey = (text: string, platform: Platform): string | null => {
  const chord = parse(text, platform)
  return chord === null ? null : serialize(chord)
}

// The physical key also names a pressed key whose character the modifiers or the layout change.
const physicalKey = (event: PressedKey): string | null => {
  const match = /^(?:Key([A-Z])|Digit(\d))$/.exec(event.code)
  if (match === null) return null
  // Option changes the character typed on macOS.
  if (event.altKey) return (match[1] ?? match[2]!).toLowerCase()
  // A French layout types digits with Shift, so ⌘ with the 1 key reports "&".
  return match[2] !== undefined && (event.metaKey || event.ctrlKey) ? match[2] : null
}

// The written forms a pressed key can match.
export const eventKeys = (event: PressedKey): ReadonlyArray<string> => {
  const pressed = {
    ctrl: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
    meta: event.metaKey,
    key: canonicalKey(event.key),
  }
  // The layout may need Shift or Option to type a symbol, so the symbol alone names it.
  const symbol = /^[^\p{L}\p{N}]$/u.test(event.key)
  const typed = symbol ? { ...pressed, shift: false, alt: false } : pressed
  const physical = physicalKey(event)
  const forms = [serialize(typed)]
  // ⌘ makes macOS report the unshifted symbol, so "mod+shift+;" names ⇧⌘; as pressed.
  if (symbol && (event.shiftKey || event.altKey)) forms.push(serialize(pressed))
  if (physical !== null) forms.push(serialize({ ...pressed, key: physical }))
  return forms
}

const KEY_LABELS: Readonly<Record<string, string>> = {
  escape: "Esc",
  arrowup: "↑",
  arrowdown: "↓",
  arrowleft: "←",
  arrowright: "→",
}

const MAC_KEY_LABELS: Readonly<Record<string, string>> = { backspace: "⌫" }

const capitalized = (key: string) => key[0]!.toUpperCase() + key.slice(1)

const keyLabel = (key: string, { mac }: Platform) =>
  (mac ? MAC_KEY_LABELS[key] : undefined) ?? KEY_LABELS[key] ?? capitalized(key)

export const formatKey = (text: string, platform: Platform): string => {
  const chord = parse(text, platform)
  if (chord === null) return text
  const key = keyLabel(chord.key, platform)
  if (platform.mac) {
    return [chord.ctrl && "⌃", chord.alt && "⌥", chord.shift && "⇧", chord.meta && "⌘", key]
      .filter(Boolean)
      .join("")
  }
  return [
    chord.ctrl && "Ctrl",
    chord.shift && "Shift",
    chord.alt && "Alt",
    chord.meta && "Super",
    key,
  ]
    .filter(Boolean)
    .join("+")
}

const ARIA_KEY_NAMES: Readonly<Record<string, string>> = {
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  pageup: "PageUp",
  pagedown: "PageDown",
}

// The form `aria-keyshortcuts` takes: modifiers and key named as `KeyboardEvent.key` names them.
export const ariaKey = (text: string, platform: Platform): string => {
  const chord = parse(text, platform)
  if (chord === null) return text
  const key = ARIA_KEY_NAMES[chord.key] ?? capitalized(chord.key)
  return [
    chord.ctrl && "Control",
    chord.alt && "Alt",
    chord.shift && "Shift",
    chord.meta && "Meta",
    key,
  ]
    .filter(Boolean)
    .join("+")
}
