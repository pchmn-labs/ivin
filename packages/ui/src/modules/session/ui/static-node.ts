import { type ReactNode, isValidElement } from "react"

const ATTRIBUTES: Record<string, string> = { className: "class", srcSet: "srcset", htmlFor: "for" }

// The editor builds its markers outside React: a plugin's file icon is plain markup, drawn here as DOM.
// A component with hooks, or anything other than tags and text, draws nothing.
export const staticNode = (node: ReactNode): Node | null => {
  if (typeof node === "string" || typeof node === "number")
    return document.createTextNode(String(node))
  if (!isValidElement<Record<string, unknown>>(node)) return null
  const { type, props } = node
  if (typeof type === "function") {
    try {
      return staticNode((type as (props: unknown) => ReactNode)(props))
    } catch {
      return null
    }
  }
  if (typeof type !== "string") return null
  const element = document.createElement(type)
  for (const [key, value] of Object.entries(props)) {
    if (key === "children") continue
    const name = ATTRIBUTES[key] ?? key
    if (typeof value === "string" || typeof value === "number")
      element.setAttribute(name, String(value))
    else if (value === true) element.setAttribute(name, "")
  }
  for (const child of [props.children as ReactNode].flat(Infinity as 1)) {
    if (child == null || typeof child === "boolean") continue
    const drawn = staticNode(child as ReactNode)
    if (drawn === null) return null
    element.append(drawn)
  }
  return element
}
