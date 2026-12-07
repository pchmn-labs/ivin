const WEB_PROTOCOLS = new Set(["http:", "https:"])
const SYSTEM_PROTOCOLS = new Set(["mailto:"])

// `web` follows the user's choice between the browser view and the default browser.
export type LinkTarget = "app" | "web" | "system" | "nowhere"

const withoutQueryOrHash = ({ protocol, host, pathname }: URL) => `${protocol}//${host}${pathname}`

export const isWebUrl = (url: unknown): url is string =>
  typeof url === "string" && URL.canParse(url) && WEB_PROTOCOLS.has(new URL(url).protocol)

export const linkTarget = (url: string, appPage: string): LinkTarget => {
  if (!URL.canParse(url)) return "nowhere"
  const target = new URL(url)
  if (withoutQueryOrHash(target) === withoutQueryOrHash(new URL(appPage))) return "app"
  if (WEB_PROTOCOLS.has(target.protocol)) return "web"
  return SYSTEM_PROTOCOLS.has(target.protocol) ? "system" : "nowhere"
}

// Where a page of the browser view goes: it never loads the app's own page.
export const pageLinkTarget = (url: string, appPage: string): LinkTarget => {
  const target = linkTarget(url, appPage)
  return target === "app" ? "nowhere" : target
}

// Sites such as Google refuse to sign in a browser whose user agent names Electron.
export const browserUserAgent = (userAgent: string) =>
  userAgent
    .split(/ (?![^(]*\))/)
    .filter(
      (token) => token.startsWith("(") || /^(Mozilla|AppleWebKit|Chrome|Safari)\//.test(token),
    )
    .join(" ")
