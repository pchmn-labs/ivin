export const BROWSER_VIEW = "browser/page"
export const BROWSER_PLUGIN = "browser"
export const OPEN_LINKS_IN = "openLinksIn"

export type LinkPlace = "ivin" | "defaultBrowser"

export const isWebLink = (href: string | null | undefined): href is string =>
  typeof href === "string" && /^https?:\/\//i.test(href) && URL.canParse(href)

// The `browser` plugin's setting picks one place; ⌘ (or a middle click) picks the other.
export const linkPlace = (setting: unknown, otherPlace: boolean): LinkPlace => {
  const chosen: LinkPlace = setting === "Default browser" ? "defaultBrowser" : "ivin"
  if (!otherPlace) return chosen
  return chosen === "ivin" ? "defaultBrowser" : "ivin"
}

// ⌘-click on macOS, Ctrl-click elsewhere, or a middle click.
export const wantsOtherPlace = (
  event: Pick<MouseEvent, "metaKey" | "ctrlKey" | "button">,
  mac: boolean,
) => (mac ? event.metaKey : event.ctrlKey) || event.button === 1
