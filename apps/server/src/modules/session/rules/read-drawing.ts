import { type Drawing, DRAWING_LIMITS } from "@ivin/contracts/drawing"
import { type DefaultTreeAdapterTypes, parse, serialize } from "parse5"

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

const clean = (node: Node) => {
  if (!("childNodes" in node)) return
  node.childNodes = node.childNodes.filter(({ nodeName }) => !REMOVED.has(nodeName))
  if ("attrs" in node) {
    node.attrs = node.attrs.filter(({ name, value }) => isSafe(node.tagName, name, value))
    // A form's fields and layout stay, without anything to send them.
    if (node.tagName === "form") node.nodeName = node.tagName = "div"
  }
  node.childNodes.forEach(clean)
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
  const document = parse(html, { scriptingEnabled: false })
  clean(document)
  const body = childOf(childOf(document, "html"), "body")
  if (!body || !("childNodes" in body) || !body.childNodes.some(showsSomething))
    return { problem: "html draws nothing: it is empty, or only holds what ivin takes out." }
  return { drawing: { title, html: serialize(document) } }
}
