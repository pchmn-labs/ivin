const maxLines = 2000
const maxCharacters = 200_000

const format = (n: number) => n.toLocaleString("en-US")

const countLines = (text: string) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0)

export const cutText = (text: string): { shown: string; note: string } | null => {
  let end = -1
  let lineCut = true
  for (let i = 0; i < maxLines; i++) {
    end = text.indexOf("\n", end + 1)
    if (end === -1) {
      lineCut = false
      break
    }
  }
  if (text.length > maxCharacters && (!lineCut || end > maxCharacters)) {
    return {
      shown: text.slice(0, maxCharacters),
      note: `Showing the first ${format(maxCharacters)} of ${format(text.length)} characters.`,
    }
  }
  if (!lineCut) return null
  const total = countLines(text)
  if (total <= maxLines) return null
  return {
    shown: text.slice(0, end),
    note: `Showing the first ${format(maxLines)} of ${format(total)} lines.`,
  }
}
