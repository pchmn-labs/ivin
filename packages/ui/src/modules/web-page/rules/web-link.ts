import type { ViewParams } from "@ivin/plugin-api/ui"

export const BROWSER_VIEW = "browser/page"
export const BROWSER_PLUGIN = "browser"
export const OPEN_LINKS_IN = "openLinksIn"
export const LINK_RULES = "linkRules"

export type LinkPlace = "ivin" | "defaultBrowser"

export const isWebLink = (href: string | null | undefined): href is string =>
  typeof href === "string" && /^https?:\/\//i.test(href) && URL.canParse(href)

export interface LinkSettings {
  readonly openLinksIn: unknown
  readonly linkRules: unknown
}

const placeOf = (setting: unknown): LinkPlace =>
  setting === "Default browser" ? "defaultBrowser" : "ivin"

// An empty pattern would match every link, so it counts as a rule not written yet.
const matches = (pattern: unknown, url: string) => {
  if (typeof pattern !== "string" || pattern === "") return false
  try {
    return new RegExp(pattern).test(url)
  } catch {
    return false
  }
}

// The first rule whose pattern matches picks the place, else `openLinksIn`; ⌘ (or a middle click) picks the other.
export const linkPlace = (
  { openLinksIn, linkRules }: LinkSettings,
  url: string,
  otherPlace: boolean,
): LinkPlace => {
  const rules: ReadonlyArray<unknown> = Array.isArray(linkRules) ? linkRules : []
  const rule = rules.find(
    (rule): rule is { openIn: unknown } =>
      typeof rule === "object" &&
      rule !== null &&
      matches((rule as Record<string, unknown>)["pattern"], url),
  )
  const chosen = placeOf(rule === undefined ? openLinksIn : rule.openIn)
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
