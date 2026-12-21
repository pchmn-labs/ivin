const ALLOWED_TAGS = new Set([
  "a",
  "blockquote",
  "br",
  "code",
  "del",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "li",
  "ol",
  "p",
  "pre",
  "span",
  "strong",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "ul",
])

const ALLOWED_ATTRIBUTES: Readonly<Record<string, ReadonlyArray<string>>> = {
  a: ["href", "title"],
  code: ["class"],
  ol: ["start"],
  span: ["class"],
  td: ["align"],
  th: ["align"],
}

// Elements whose text is not content: dropped with their children instead of unwrapped.
const DROPPED_WITH_CONTENT = "script, style, template, iframe, object, embed, noscript, svg, math"

const isSafeLink = (href: string) => {
  try {
    const { protocol } = new URL(href)
    return protocol === "http:" || protocol === "https:"
  } catch {
    return false
  }
}

const clean = (parent: Element) => {
  for (const child of Array.from(parent.children)) {
    if (child.matches(DROPPED_WITH_CONTENT)) {
      child.remove()
      continue
    }
    clean(child)
    const tag = child.localName
    if (!ALLOWED_TAGS.has(tag)) {
      child.replaceWith(...Array.from(child.childNodes))
      continue
    }
    const allowed = ALLOWED_ATTRIBUTES[tag] ?? []
    for (const { name, value } of Array.from(child.attributes)) {
      if (!allowed.includes(name) || (name === "href" && !isSafeLink(value))) {
        child.removeAttribute(name)
      }
    }
  }
}

// Hover text carries the JSDoc of project code, which may hold HTML.
export const sanitizeHTML = (html: string): string => {
  const { body } = new DOMParser().parseFromString(html, "text/html")
  clean(body)
  return body.innerHTML
}
