// What the user typed, as the address to load: without a scheme it opens as https.
export const addressOf = (input: string): string | null => {
  const text = input.trim()
  if (text === "") return null
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`
  if (!URL.canParse(withScheme)) return null
  const url = new URL(withScheme)
  return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null
}

// The bar shows the host apart from the rest, which it draws fainter.
export const addressParts = (url: string): { readonly host: string; readonly rest: string } => {
  if (!URL.canParse(url)) return { host: url, rest: "" }
  const { host, pathname, search, hash } = new URL(url)
  return { host, rest: `${pathname === "/" ? "" : pathname}${search}${hash}` }
}
