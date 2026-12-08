import type { ViewParams } from "@ivin/plugin-api/ui"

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

export const wantsOtherPlace = (
  event: Pick<MouseEvent, "metaKey" | "ctrlKey" | "button">,
  mac: boolean,
) => (mac ? event.metaKey : event.ctrlKey) || event.button === 1

const sameAddress = (a: string, b: string) =>
  URL.canParse(a) && URL.canParse(b) && new URL(a).href === new URL(b).href

export interface ShownPage {
  readonly params: ViewParams
  readonly address: string
}

// A view that has since left the address it opened with no longer counts as that link's.
export const linkViewParams = (
  shown: ReadonlyArray<ShownPage>,
  url: string,
  newPageId: () => string,
): ViewParams =>
  shown.find((page) => sameAddress(page.address, url))?.params ?? { url, pageId: newPageId() }
