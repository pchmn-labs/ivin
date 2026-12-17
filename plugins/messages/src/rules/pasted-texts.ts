const OPEN = '<pasted-text chars="'
const CLOSE = "\n</pasted-text>"

// Plugins import no contracts, so this reads the block format of `@ivin/contracts/pasted-text` itself.
export const pastedTexts = (text: string): ReadonlyArray<string> => {
  const found: Array<string> = []
  let at = 0
  for (let open = text.indexOf(OPEN); open !== -1; open = text.indexOf(OPEN, at)) {
    const sizeEnd = text.indexOf('">\n', open + OPEN.length)
    const size = sizeEnd === -1 ? NaN : Number(text.slice(open + OPEN.length, sizeEnd))
    const start = sizeEnd + 3
    if (!Number.isInteger(size) || !text.startsWith(CLOSE, start + size)) {
      at = open + 1
      continue
    }
    found.push(text.slice(start, start + size))
    at = start + size + CLOSE.length
  }
  return found
}
