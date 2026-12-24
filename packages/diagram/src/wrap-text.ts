// Widths of the characters 32 to 126 in macOS's system font at 13 px, in hundredths of the font size.
const REGULAR = [
  28, 31, 47, 62, 62, 92, 71, 29, 38, 38, 47, 62, 29, 47, 29, 30, 62, 46, 60, 62, 64, 61, 63, 56,
  63, 63, 29, 29, 62, 62, 62, 51, 91, 67, 65, 71, 72, 59, 57, 74, 74, 26, 53, 65, 56, 87, 74, 77,
  63, 77, 65, 63, 63, 73, 67, 96, 67, 65, 66, 38, 30, 38, 62, 58, 49, 55, 61, 55, 61, 57, 36, 60,
  58, 24, 24, 54, 25, 86, 58, 58, 60, 60, 38, 52, 36, 58, 54, 77, 52, 54, 53, 38, 25, 38, 62,
]
const BOLD = [
  26, 34, 53, 65, 65, 99, 73, 32, 41, 41, 47, 65, 32, 47, 32, 32, 66, 49, 62, 65, 67, 64, 66, 59,
  67, 66, 32, 32, 65, 65, 65, 54, 92, 71, 68, 73, 73, 61, 58, 75, 76, 30, 57, 69, 58, 89, 75, 78,
  65, 78, 67, 66, 65, 75, 70, 99, 71, 68, 67, 41, 32, 41, 65, 61, 49, 57, 63, 57, 63, 58, 39, 63,
  61, 27, 27, 58, 27, 91, 61, 60, 63, 63, 41, 55, 39, 61, 56, 82, 56, 57, 55, 41, 28, 41, 65,
]

// The fonts of other systems are a little wider than macOS's.
const MARGIN = 1.05
const ACCENTS = /\p{Mark}/gu
const WIDE =
  /[\p{Extended_Pictographic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

export interface Font {
  readonly size: number
  readonly bold?: boolean
}

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" })
const graphemesOf = (text: string) => Array.from(graphemes.segment(text), ({ segment }) => segment)

const widthOfGrapheme = (grapheme: string, bold: boolean) => {
  if (WIDE.test(grapheme)) return 125
  const base = grapheme.normalize("NFD").replaceAll(ACCENTS, "")
  return (bold ? BOLD : REGULAR)[base.charCodeAt(0) - 32] ?? 90
}

export const textWidth = (text: string, { size, bold = false }: Font) =>
  (graphemesOf(text).reduce((sum, one) => sum + widthOfGrapheme(one, bold), 0) / 100) *
  size *
  MARGIN

// Where a name with no space may go to the next line: after a separator or before a capital.
const NAME_PARTS = /(?<=[_\-/.:@,])(?=[^\s])|(?<=\p{Ll})(?=\p{Lu})/u

const pieces = (word: string, width: number, font: Font): ReadonlyArray<string> => {
  if (textWidth(word, font) <= width) return [word]
  const fitted: string[] = []
  let line = ""
  const add = (piece: string) => {
    if (line !== "" && textWidth(line + piece, font) > width) {
      fitted.push(line)
      line = ""
    }
    line += piece
  }
  for (const part of word.split(NAME_PARTS))
    if (textWidth(part, font) <= width) add(part)
    else for (const one of graphemesOf(part)) add(one)
  return line === "" ? fitted : [...fitted, line]
}

export const wrapText = (text: string, width: number, font: Font): ReadonlyArray<string> => {
  const lines: string[] = []
  let line = ""
  for (const word of text.split(/\s+/u).filter(Boolean)) {
    if (line !== "" && textWidth(`${line} ${word}`, font) <= width) {
      line = `${line} ${word}`
      continue
    }
    if (line !== "") lines.push(line)
    const parts = pieces(word, width, font)
    lines.push(...parts.slice(0, -1))
    line = parts.at(-1) ?? ""
  }
  return line === "" ? lines : [...lines, line]
}
