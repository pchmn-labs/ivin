import { Settings, defaultSettings } from "@ivin/contracts/setting"
import { parseJsonc } from "@ivin/contracts/jsonc"

export type ColorScheme = Settings["window"]["colorScheme"]

const SCHEMES: ReadonlyArray<unknown> = Settings.fields.window.fields.colorScheme.literals

export const isColorScheme = (value: unknown): value is ColorScheme => SCHEMES.includes(value)

// The window opens in its scheme, before the page reports it, so it does not flash the other one.
export const colorSchemeFrom = (settingsFile: string | null): ColorScheme => {
  const parsed = settingsFile === null ? null : parseJsonc(settingsFile)
  if (parsed === null || !parsed.ok) return defaultSettings.window.colorScheme
  const window = (parsed.value as { window?: { colorScheme?: unknown } } | null)?.window
  const scheme = typeof window === "object" && window !== null ? window.colorScheme : undefined
  return isColorScheme(scheme) ? scheme : defaultSettings.window.colorScheme
}
