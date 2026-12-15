import { defaultSettings } from "@ivin/contracts/setting"
import { parseJsonc } from "@ivin/contracts/jsonc"

export interface LoadedPage {
  readonly key: string
  readonly visible: boolean
  // Rises each time the page is shown, so the smallest is the page shown least recently.
  readonly shownAt: number
}

// The hidden pages to put to sleep, least recently shown first, so that at most `max` stay loaded.
export const pagesToSleep = (
  pages: ReadonlyArray<LoadedPage>,
  max: number,
  keep: string | null,
): string[] =>
  pages
    .filter((page) => !page.visible && page.key !== keep)
    .toSorted((a, b) => a.shownAt - b.shownAt)
    .slice(0, Math.max(0, pages.length - max))
    .map((page) => page.key)

export const maxLoadedPagesFrom = (settingsFile: string | null): number => {
  const parsed = settingsFile === null ? null : parseJsonc(settingsFile)
  const webPages =
    parsed !== null && parsed.ok && typeof parsed.value === "object" && parsed.value !== null
      ? (parsed.value as { webPages?: unknown }).webPages
      : undefined
  const max =
    typeof webPages === "object" && webPages !== null
      ? (webPages as { maxLoaded?: unknown }).maxLoaded
      : undefined
  return typeof max === "number" && Number.isInteger(max) && max >= 1
    ? max
    : defaultSettings.webPages.maxLoaded
}
