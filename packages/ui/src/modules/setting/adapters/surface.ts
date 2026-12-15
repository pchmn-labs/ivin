import { Settings } from "@ivin/contracts/setting"

type Surface = Settings["window"]["surface"]

const KEY = "ivin.window.surface"
const SURFACES: ReadonlyArray<string | null> = Settings.fields.window.fields.surface.literals

export const readStoredSurface = (): Surface | null => {
  const stored = localStorage.getItem(KEY)
  return SURFACES.includes(stored) ? (stored as Surface) : null
}

export const storeSurface = (surface: Surface): void => localStorage.setItem(KEY, surface)

export const showSurface = (surface: Surface): void => {
  document.documentElement.dataset.surface = surface
}
