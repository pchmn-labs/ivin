import { defaultSettings } from "@ivin/contracts/setting"
import { parseJsonc } from "@ivin/contracts/jsonc"

const wholeNumberFrom = (
  settingsFile: string | null,
  name: keyof typeof defaultSettings.webPages,
  min: number,
): number => {
  const parsed = settingsFile === null ? null : parseJsonc(settingsFile)
  const webPages =
    parsed !== null && parsed.ok && typeof parsed.value === "object" && parsed.value !== null
      ? (parsed.value as { webPages?: unknown }).webPages
      : undefined
  const value =
    typeof webPages === "object" && webPages !== null
      ? (webPages as Record<string, unknown>)[name]
      : undefined
  return typeof value === "number" && Number.isInteger(value) && value >= min
    ? value
    : defaultSettings.webPages[name]
}

export const maxLoadedPagesFrom = (settingsFile: string | null): number =>
  wholeNumberFrom(settingsFile, "maxLoaded", 1)

// The server gives up on a page action after 45 s.
const LONGEST_CURSOR_MS = 5_000

export const agentCursorMsFrom = (settingsFile: string | null): number =>
  Math.min(LONGEST_CURSOR_MS, wholeNumberFrom(settingsFile, "agentCursorMs", 0))
