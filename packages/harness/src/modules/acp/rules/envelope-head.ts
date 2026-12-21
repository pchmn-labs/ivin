export interface EnvelopeHead {
  readonly id: number | string | undefined
  // The top-level keys read before the head was cut.
  readonly keys: ReadonlySet<string>
}

const scalarEnd = (text: string, from: number) => {
  let end = from
  while (end < text.length && !",}]".includes(text[end] ?? "")) end++
  return end
}

const stringEnd = (text: string, from: number) => {
  for (let i = from + 1; i < text.length; i++) {
    if (text[i] === "\\") i++
    else if (text[i] === '"') return i + 1
  }
  return -1
}

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// Reads the top-level keys of a JSON object cut short, and its `id` when that came before the cut.
export const envelopeHead = (head: string): EnvelopeHead => {
  const keys = new Set<string>()
  let id: number | string | undefined
  let depth = 0
  let expectKey = false
  let key: string | null = null
  let i = 0
  while (i < head.length) {
    const char = head[i] ?? ""
    if (char === '"') {
      const end = stringEnd(head, i)
      if (end === -1) break
      if (depth === 1 && expectKey) {
        const name = parsed(head.slice(i, end))
        if (typeof name === "string") {
          key = name
          keys.add(name)
        }
        expectKey = false
      } else if (depth === 1 && key === "id") {
        const value = parsed(head.slice(i, end))
        if (typeof value === "string") id = value
      }
      i = end
      continue
    }
    if (char === "{" || char === "[") {
      depth++
      if (depth === 1) expectKey = true
    } else if (char === "}" || char === "]") depth--
    else if (char === "," && depth === 1) {
      expectKey = true
      key = null
    } else if (depth === 1 && key === "id" && /[-\d]/.test(char)) {
      const end = scalarEnd(head, i)
      if (end === head.length) break
      const value = parsed(head.slice(i, end))
      if (typeof value === "number") id = value
      i = end
      continue
    }
    i++
  }
  return { id, keys }
}
