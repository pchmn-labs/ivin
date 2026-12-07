import "../../../core/desktop-bridge.ts"

// Null once the default browser opened the address, else why not; outside the desktop app, a new tab.
export const openInDefaultBrowser = async (url: string): Promise<string | null> => {
  const bridge: Partial<Window["ivin"]> | null = "ivin" in window ? window.ivin : null
  if (bridge?.openExternal === undefined) {
    window.open(url, "_blank", "noopener")
    return null
  }
  return bridge.openExternal(url).catch((error: unknown) => String(error))
}

export const onUnroutedWebLink = (
  listener: (link: { readonly url: string; readonly otherPlace: boolean }) => void,
): (() => void) => {
  const bridge: Partial<Window["ivin"]> | null = "ivin" in window ? window.ivin : null
  return bridge?.onWebLink?.(listener) ?? (() => {})
}
