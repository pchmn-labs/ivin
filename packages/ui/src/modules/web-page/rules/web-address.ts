export const addressOf = (input: string): string | null => {
  const text = input.trim()
  if (text === "") return null
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`
  if (!URL.canParse(withScheme)) return null
  const url = new URL(withScheme)
  // Chromium's parser keeps a space in a host, as %20.
  if (url.hostname.includes("%20")) return null
  return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null
}

// The bar shows the host apart from the rest, which it draws fainter.
export const addressParts = (url: string): { readonly host: string; readonly rest: string } => {
  if (!URL.canParse(url)) return { host: url, rest: "" }
  const { host, pathname, search, hash } = new URL(url)
  return { host, rest: `${pathname === "/" ? "" : pathname}${search}${hash}` }
}
