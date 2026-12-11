// The drawn text of a message row is its text nodes in order, those under `[data-text-skip]` left out.
const SKIP = "[data-text-skip]"

const textNodes = (root: Element): ReadonlyArray<Text> => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  })
  const nodes: Text[] = []
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode())
    nodes.push(node as Text)
  return nodes
}

export const drawnText = (root: Element) =>
  textNodes(root)
    .map((node) => node.data)
    .join("")

// The offset in the drawn text of a boundary point inside `root`.
export const drawnOffset = (root: Element, container: Node, offset: number): number => {
  let at = 0
  for (const node of textNodes(root)) {
    const probe = document.createRange()
    probe.selectNodeContents(node)
    const where = probe.comparePoint(container, offset)
    if (where < 0) break
    if (where > 0) {
      at += node.data.length
      continue
    }
    if (node === container) return at + offset
    // A point between elements, at the node's start or its end.
    probe.collapse(true)
    return probe.comparePoint(container, offset) > 0 ? at + node.data.length : at
  }
  return at
}

// A DOM range over drawn-text offsets [start, end); null when the text is shorter.
export const drawnRange = (root: Element, start: number, end: number): Range | null => {
  const range = document.createRange()
  let at = 0
  let started = false
  for (const node of textNodes(root)) {
    const next = at + node.data.length
    if (!started && start < next) {
      range.setStart(node, start - at)
      started = true
    }
    if (started && end <= next) {
      range.setEnd(node, end - at)
      return range
    }
    at = next
  }
  return null
}

// Range.getClientRects() also returns the box of each element the range holds whole, such as a paragraph or a list.
export const textRects = (root: Element, range: Range): DOMRect[] =>
  textNodes(root)
    .filter((node) => range.intersectsNode(node))
    .flatMap((node) => {
      const part = document.createRange()
      part.selectNodeContents(node)
      if (node === range.startContainer) part.setStart(node, range.startOffset)
      if (node === range.endContainer) part.setEnd(node, range.endOffset)
      return [...part.getClientRects()]
    })
