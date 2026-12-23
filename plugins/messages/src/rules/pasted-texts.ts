const OPEN = /<(pasted|quoted)-text chars="(\d+)"[^>\n]*>\n/g

// Plugins import no contracts, so this reads the block formats of `@ivin/contracts/message-block` itself.
export const pastedTexts = (text: string): ReadonlyArray<string> => {
  const found: Array<string> = []
  let at = 0
  for (const match of text.matchAll(OPEN)) {
    if (match.index < at) continue
    const [tag, kind, chars] = match
    const start = match.index + tag.length
    const end = start + Number(chars)
    const close = `\n</${kind}-text>`
    if (!text.startsWith(close, end)) continue
    if (kind === "pasted") found.push(text.slice(start, end))
    at = end + close.length
  }
  return found
}
