export interface AxProperty {
  readonly name: string
  readonly value?: { readonly value?: unknown }
}

export interface AxNode {
  readonly nodeId: string
  readonly ignored?: boolean
  readonly role?: { readonly value?: unknown }
  readonly name?: { readonly value?: unknown }
  readonly value?: { readonly value?: unknown }
  readonly properties?: ReadonlyArray<AxProperty>
  readonly childIds?: ReadonlyArray<string>
  readonly backendDOMNodeId?: number
}

const SKIP_ROLES = new Set(["none", "presentation", "InlineTextBox", "LineBreak"])

const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "textbox",
  "searchbox",
  "combobox",
  "listbox",
  "option",
  "checkbox",
  "radio",
  "switch",
  "slider",
  "spinbutton",
  "tab",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "treeitem",
])

const SHOWN_PROPERTIES = new Set([
  "checked",
  "disabled",
  "expanded",
  "focused",
  "level",
  "pressed",
  "required",
  "selected",
])

const stringOf = (field?: { readonly value?: unknown }): string =>
  typeof field?.value === "string" ? field.value.trim() : ""

const compact = (text: string) => text.replaceAll(/\s+/g, " ").trim()

const formatProps = (properties?: ReadonlyArray<AxProperty>) => {
  if (!properties) return ""
  const parts: string[] = []
  for (const prop of properties) {
    if (!SHOWN_PROPERTIES.has(prop.name)) continue
    const val = prop.value?.value
    if (val === undefined || val === false || val === "" || val === "false") continue
    if (val === true || val === "true") parts.push(prop.name)
    else if (typeof val === "string" || typeof val === "number") parts.push(`${prop.name}=${val}`)
  }
  return parts.length > 0 ? ` (${parts.join(", ")})` : ""
}

export interface AxRef {
  readonly nodeId: number
  // The element's accessible name, empty when it has none.
  readonly name: string
}

// Formats a CDP Accessibility.getFullAXTree result into an indented text tree and ref -> element map.
export const formatAxTree = (nodes: ReadonlyArray<AxNode>) => {
  const byId = new Map<string, AxNode>()
  const referenced = new Set<string>()
  for (const node of nodes) {
    byId.set(node.nodeId, node)
    for (const childId of node.childIds ?? []) referenced.add(childId)
  }
  const roots = nodes.filter((node) => !referenced.has(node.nodeId))
  const lines: string[] = []
  const refs = new Map<string, AxRef>()
  let nextRef = 1

  const visit = (nodeId: string, depth: number) => {
    const node = byId.get(nodeId)
    if (!node) return
    const role = stringOf(node.role)
    const name = compact(stringOf(node.name))
    const value = compact(stringOf(node.value))
    const ignored = node.ignored === true || SKIP_ROLES.has(role)
    const isGeneric = role === "generic" || role === "LayoutTable" || role === "LayoutTableRow"

    const showSelf =
      !ignored &&
      role !== "" &&
      (!isGeneric || name !== "" || value !== "") &&
      !(role === "StaticText" && name === "")

    let childDepth = depth
    if (showSelf) {
      let refTag = ""
      if (
        node.backendDOMNodeId !== undefined &&
        (INTERACTIVE_ROLES.has(role) ||
          (role !== "StaticText" && role !== "RootWebArea" && name !== ""))
      ) {
        const ref = `e${nextRef++}`
        refs.set(ref, { nodeId: node.backendDOMNodeId, name })
        refTag = ` [${ref}]`
      }
      const namePart = name !== "" ? ` ${JSON.stringify(name)}` : ""
      const valuePart = value !== "" && value !== name ? ` value=${JSON.stringify(value)}` : ""
      const propsPart = formatProps(node.properties)
      lines.push(`${"  ".repeat(depth)}${role}${refTag}${namePart}${valuePart}${propsPart}`)
      childDepth = depth + 1
    }

    for (const childId of node.childIds ?? []) visit(childId, childDepth)
  }

  for (const root of roots) visit(root.nodeId, 0)
  return { text: lines.join("\n"), refs }
}
