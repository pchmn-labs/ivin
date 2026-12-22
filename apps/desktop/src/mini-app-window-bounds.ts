export interface Rect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export const DEFAULT_SIZE = { width: 960, height: 640 } as const
const MIN_SIZE = { width: 320, height: 240 } as const

export const isRect = (value: unknown): value is Rect => {
  if (typeof value !== "object" || value === null) return false
  const { x, y, width, height } = value as Record<string, unknown>
  return (
    [x, y, width, height].every((n) => typeof n === "number" && Number.isFinite(n)) &&
    (width as number) > 0 &&
    (height as number) > 0
  )
}

const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

const fitIn = (size: { width: number; height: number }, area: Rect) => ({
  width: clamp(Math.round(size.width), Math.min(MIN_SIZE.width, area.width), area.width),
  height: clamp(Math.round(size.height), Math.min(MIN_SIZE.height, area.height), area.height),
})

const centred = (size: { width: number; height: number }, area: Rect): Rect => {
  const { width, height } = fitIn(size, area)
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height,
  }
}

// `areas` are the screens' work areas, the primary one first. A window kept on a screen that is
// gone, or partly off its screen, comes back whole on the screen it overlaps most, else the primary.
export const placeWindow = (stored: unknown, areas: ReadonlyArray<Rect>): Rect | null => {
  const primary = areas[0]
  if (primary === undefined) return isRect(stored) ? stored : null
  if (!isRect(stored)) return centred(DEFAULT_SIZE, primary)
  let best: Rect | null = null
  let bestOverlap = 0
  for (const area of areas) {
    const shared = overlap(stored, area)
    if (shared > bestOverlap) {
      best = area
      bestOverlap = shared
    }
  }
  if (best === null) return centred(stored, primary)
  const { width, height } = fitIn(stored, best)
  return {
    x: clamp(Math.round(stored.x), best.x, best.x + best.width - width),
    y: clamp(Math.round(stored.y), best.y, best.y + best.height - height),
    width,
    height,
  }
}

// The file maps a mini-app's id to its window's last bounds; anything else in it is dropped.
export const parseStoredBounds = (text: string | null): Record<string, Rect> => {
  if (text === null) return {}
  try {
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => isRect(value)))
  } catch {
    return {}
  }
}
