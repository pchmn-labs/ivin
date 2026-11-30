// Trimmed to three quarters of `limit` once it is passed, so a flood does not slice on every chunk.
export const appendScrollback = (buffer: string, chunk: string, limit: number) => {
  const joined = buffer + chunk
  if (joined.length <= limit) return joined
  const cut = joined.length - Math.floor(limit * 0.75)
  // A newline far past the cut, such as the one ending a long flood, would drop what is kept.
  const newline = joined.indexOf("\n", cut)
  if (newline !== -1 && newline < cut + Math.floor(limit * 0.25)) return joined.slice(newline + 1)
  // Never start on the second half of a surrogate pair.
  const code = joined.charCodeAt(cut)
  return joined.slice(code >= 0xdc00 && code <= 0xdfff ? cut + 1 : cut)
}
