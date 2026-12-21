// Chrome's reduced user agent: Electron's own without the app and `Electron/` tokens, which some sites refuse to sign in.
export const chromeUserAgent = (userAgent: string) =>
  userAgent
    .split(/ (?![^(]*\))/)
    .filter(
      (token) => token.startsWith("(") || /^(Mozilla|AppleWebKit|Chrome|Safari)\//.test(token),
    )
    .map((token) => token.replace(/^Chrome\/(\d+)[.\d]*$/, "Chrome/$1.0.0.0"))
    .join(" ")

const GREASE_CHARS = [" ", "(", ":", "-", ".", "/", ")", ";", "=", "?", "_"]
const GREASE_VERSIONS = ["8", "99", "24"]

// The low-entropy client hints Chromium sends with no embedder brand, as Electron sends them on subresources.
export const chromeClientHints = (
  chromeVersion: string,
  platform: NodeJS.Platform,
): Record<string, string> => {
  const major = Number.parseInt(chromeVersion, 10)
  const grease = `"Not${GREASE_CHARS[major % 11]}A${GREASE_CHARS[(major + 1) % 11]}Brand";v="${GREASE_VERSIONS[major % 3]}"`
  const chromium = `"Chromium";v="${major}"`
  return {
    "sec-ch-ua": major % 2 === 0 ? `${grease}, ${chromium}` : `${chromium}, ${grease}`,
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": `"${platform === "darwin" ? "macOS" : platform === "win32" ? "Windows" : "Linux"}"`,
  }
}

// Secure contexts only: Chromium sends no client hints to a plain http page.
export const takesClientHints = (url: string) => {
  if (!URL.canParse(url)) return false
  const { protocol, hostname } = new URL(url)
  if (protocol === "https:") return true
  return (
    protocol === "http:" &&
    (hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname === "[::1]" ||
      /^127\.\d+\.\d+\.\d+$/.test(hostname))
  )
}

// A Chrome User-Agent without Chrome's brands triggers Google's full sign-in flow, which rejects an embedded browser after the email step; Electron's User-Agent gets the lite flow.
export const isGoogleSignInUrl = (url: string) => url.startsWith("https://accounts.google.com/")

export const browserRequestHeaders = (
  requestHeaders: Record<string, string>,
  {
    url,
    resourceType,
    clientHints,
    electronUserAgent,
  }: {
    readonly url: string
    readonly resourceType: string
    readonly clientHints: Record<string, string>
    readonly electronUserAgent: string
  },
): Record<string, string> | null => {
  let next = requestHeaders
  if (
    (resourceType === "mainFrame" || resourceType === "subFrame") &&
    !Object.keys(requestHeaders).some((name) => name.toLowerCase() === "sec-ch-ua") &&
    takesClientHints(url)
  ) {
    next = { ...next, ...clientHints }
  }
  if (isGoogleSignInUrl(url)) {
    const name = Object.keys(next).find((key) => key.toLowerCase() === "user-agent")
    if (name !== undefined) next = { ...next, [name]: electronUserAgent }
  }
  return next === requestHeaders ? null : next
}
