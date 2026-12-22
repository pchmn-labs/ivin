import "../../../core/desktop-bridge.ts"
import type { Settings } from "@ivin/contracts/setting"

// A browser tab or a test has no desktop app, or one that offers only part of the bridge.
export const showColorScheme = (scheme: Settings["window"]["colorScheme"]): void => {
  const bridge: Partial<Window["ivin"]> | null = "ivin" in window ? window.ivin : null
  bridge?.setColorScheme?.(scheme)
}
