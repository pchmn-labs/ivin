import "../../../core/desktop-bridge.ts"

export const openKeybindingsFile = (): Promise<string | null> =>
  window.ivin.openKeybindingsFile().catch((error: unknown) => String(error))
