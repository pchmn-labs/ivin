import { type Drawing, DRAWING_LIMITS } from "@ivin/contracts/drawing"
import { type DefaultTreeAdapterTypes, defaultTreeAdapter, parse, serialize } from "parse5"

type Node = DefaultTreeAdapterTypes.Node

// A browser would run them, load with them or leave the page through them.
// The SVG animations go too: they can set a link's address, and nothing pauses them without a script.
const REMOVED = new Set([
  "#comment",
  "#documentType",
  "animate",
  "animateMotion",
  "animateTransform",
  "base",
  "embed",
  "frame",
  "frameset",
  "iframe",
  "link",
  "meta",
  "noscript",
  "object",
  "script",
  "set",
  "template",
])

const isSafe = (tag: string, name: string, value: string) => {
  if (name.startsWith("on") || name === "formaction" || name === "autofocus") return false
  if (name !== "href") return true
  return tag !== "a" && tag !== "area" && /^(#|data:image\/)/i.test(value.trim())
}

// What a few characters can grow to: the parser copies unclosed tags, and a `<use>` its whole target.
const MAX_ELEMENTS = 10_000
const MAX_DEPTH = 200
const MAX_CHARACTERS = 2 * DRAWING_LIMITS.html

class TooComplex extends Error {}

const parseWithin = (html: string) => {
  let elements = 0
  let characters = 0
  const createElement: typeof defaultTreeAdapter.createElement = (tag, namespace, attrs) => {
    elements++
    for (const { name, value } of attrs) characters += name.length + value.length
    if (elements > MAX_ELEMENTS || characters > MAX_CHARACTERS) throw new TooComplex()
    return defaultTreeAdapter.createElement(tag, namespace, attrs)
  }
  return parse(html, {
    scriptingEnabled: false,
    treeAdapter: { ...defaultTreeAdapter, createElement },
  })
}

const clean = (node: Node, depth = 0) => {
  if (!("childNodes" in node)) return
  if (depth > MAX_DEPTH) throw new TooComplex()
  node.childNodes = node.childNodes.filter(({ nodeName }) => !REMOVED.has(nodeName))
  if ("attrs" in node) {
    node.attrs = node.attrs.filter(({ name, value }) => isSafe(node.tagName, name, value))
    // A form's fields and layout stay, without anything to send them.
    if (node.tagName === "form") node.nodeName = node.tagName = "div"
  }
  for (const child of node.childNodes) clean(child, depth + 1)
}

const attribute = (node: Node, name: string) =>
  "attrs" in node ? node.attrs.find((attr) => attr.name === name)?.value : undefined

const checkUses = (document: Node) => {
  const byId = new Map<string, Node>()
  const index = (node: Node) => {
    const id = attribute(node, "id")
    if (id !== undefined && !byId.has(id)) byId.set(id, node)
    if ("childNodes" in node) node.childNodes.forEach(index)
  }
  index(document)
  const drawn = new Map<Node, number>()
  const count = (node: Node): number => {
    const known = drawn.get(node)
    if (known !== undefined) return known
    // A target that holds its own `<use>` counts once: the browser does not draw it again.
    drawn.set(node, 1)
    const target =
      node.nodeName === "use" ? byId.get(attribute(node, "href")?.slice(1) ?? "") : undefined
    const inner = "childNodes" in node ? node.childNodes : []
    const total = [...inner, ...(target ? [target] : [])].reduce((sum, one) => sum + count(one), 1)
    if (total > MAX_ELEMENTS * 2) throw new TooComplex()
    drawn.set(node, total)
    return total
  }
  count(document)
}

const childOf = (node: Node | undefined, name: string): Node | undefined =>
  node && "childNodes" in node
    ? node.childNodes.find(({ nodeName }) => nodeName === name)
    : undefined

const showsSomething = (node: Node): boolean => {
  if (node.nodeName === "#text") return "value" in node && node.value.trim() !== ""
  if (node.nodeName === "style") return false
  return "attrs" in node
}

export type ReadDrawing = { readonly drawing: Drawing } | { readonly problem: string }

export const readDrawing = (title: string, html: string): ReadDrawing => {
  if (title.trim() === "") return { problem: "title is empty." }
  for (const [name, text] of Object.entries({ title, html })) {
    const limit = DRAWING_LIMITS[name as keyof typeof DRAWING_LIMITS]
    if (text.length > limit)
      return { problem: `${name} has ${text.length} characters; the limit is ${limit}.` }
  }
  try {
    let clear = html
    // What is left can parse into other elements once written out, so it is cleaned until it stays the same.
    for (let pass = 0; pass < 5; pass++) {
      const document = parseWithin(clear)
      clean(document)
      checkUses(document)
      const written = serialize(document)
      if (written.length > MAX_CHARACTERS) throw new TooComplex()
      if (written !== clear) {
        clear = written
        continue
      }
      const body = childOf(childOf(document, "html"), "body")
      if (!body || !("childNodes" in body) || !body.childNodes.some(showsSomething))
        return { problem: "html draws nothing: it is empty, or only holds what ivin takes out." }
      return { drawing: { title, html: clear } }
    }
  } catch (error) {
    if (!(error instanceof TooComplex)) throw error
    return { problem: "html is too complex: it has too many elements, or nests them too deep." }
  }
  return { problem: "html cannot be read the same way twice: close its tags and simplify it." }
}
