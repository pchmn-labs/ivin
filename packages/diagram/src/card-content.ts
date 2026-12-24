import type { DiagramCard } from "@ivin/contracts/diagram"
import { textWidth, wrapText, type Font } from "./wrap-text.ts"

export const TITLE: Font = { size: 13.5, bold: true }
export const MAIN_TITLE: Font = { size: 17, bold: true }
export const BODY: Font = { size: 12.5 }

export interface PlacedText {
  readonly role: "title" | "text" | "line" | "step"
  readonly text: string
  readonly x: number
  // The baseline.
  readonly y: number
}

export interface CardContent {
  readonly height: number
  readonly texts: ReadonlyArray<PlacedText>
  readonly dots: ReadonlyArray<{ readonly category: string; readonly y: number }>
  readonly steps: ReadonlyArray<number>
}

const PAD = 14
const TITLE_X = 52
const LINE_X = 34
const MAIN_PAD = 24
const STEP_X = 52
const MIN_WIDTH = 150
const MAX_WIDTH = 246
const MAX_TEXT = 176

const paddingOf = (card: DiagramCard) => (card.main === true ? MAIN_PAD : PAD)
const titleX = (card: DiagramCard) =>
  card.main === true ? MAIN_PAD : card.icon === undefined ? PAD : TITLE_X
const titleFont = (card: DiagramCard) => (card.main === true ? MAIN_TITLE : TITLE)
const lineX = (card: DiagramCard) => (card.main === true ? MAIN_PAD + 20 : LINE_X)

export const naturalWidth = (card: DiagramCard) => {
  const pad = paddingOf(card)
  const widest = Math.max(
    titleX(card) + textWidth(card.title, titleFont(card)) + pad,
    card.text === undefined ? 0 : Math.min(textWidth(card.text, BODY), MAX_TEXT) + 2 * pad,
    ...(card.lines ?? []).map(({ text }) => lineX(card) + textWidth(text, BODY) + pad),
    ...(card.steps ?? []).map((step) => STEP_X + textWidth(step, BODY) + 18),
  )
  return Math.min(Math.max(Math.ceil(widest), MIN_WIDTH), MAX_WIDTH)
}

const longestWord = (text: string, font: Font) =>
  Math.max(0, ...text.split(/\s+/u).map((word) => textWidth(word, font)))

// Under it a word is cut in two, unless the word alone is wider than a card may be.
export const minWidth = (card: DiagramCard) => {
  const pad = paddingOf(card)
  const needed = Math.max(
    titleX(card) + longestWord(card.title, titleFont(card)) + pad,
    longestWord(card.text ?? "", BODY) + 2 * pad,
    ...(card.lines ?? []).map(({ text }) => lineX(card) + longestWord(text, BODY) + pad),
    ...(card.steps ?? []).map((step) => STEP_X + longestWord(step, BODY) + 16),
  )
  return Math.min(Math.max(Math.ceil(needed) + 1, 138), 200)
}

export const layContent = (card: DiagramCard, width: number): CardContent => {
  const main = card.main === true
  const pad = paddingOf(card)
  const texts: PlacedText[] = []
  const dots: Array<{ category: string; y: number }> = []
  const steps: number[] = []
  const write = (
    role: PlacedText["role"],
    lines: ReadonlyArray<string>,
    x: number,
    y: number,
    height: number,
  ) => lines.forEach((text, i) => texts.push({ role, text, x, y: y + i * height }))

  const titles = wrapText(card.title, width - titleX(card) - pad, titleFont(card))
  const titleHeight = main ? 22 : 18
  const header = main ? titles.length * titleHeight : Math.max(30, titles.length * titleHeight)
  const top = main ? 20 : PAD
  const firstTitle = top + (header - titles.length * titleHeight) / 2 + (main ? 16 : 14)
  write("title", titles, titleX(card), firstTitle, titleHeight)
  let y = top + header

  if (card.text !== undefined) {
    const lines = wrapText(card.text, width - 2 * pad, BODY)
    write("text", lines, pad, y + 22, 19)
    y += 9 + lines.length * 19
  }
  if (card.lines !== undefined && card.lines.length > 0) {
    y += 6
    for (const { text, category } of card.lines) {
      const x = category === undefined ? pad : lineX(card)
      const lines = wrapText(text, width - x - pad, BODY)
      write("line", lines, x, y + 16.5, 17)
      if (category !== undefined) dots.push({ category, y: y + 12 })
      y += 24 + (lines.length - 1) * 17
    }
  }
  if (card.steps !== undefined && card.steps.length > 0) {
    y += 14
    for (const step of card.steps) {
      const lines = wrapText(step, width - STEP_X - 16, BODY)
      steps.push(y + 11)
      write("step", lines, STEP_X, y + 15.5, 17)
      y += 40 + (lines.length - 1) * 17
    }
    y -= 14
  }
  return { height: Math.ceil(y + (main ? 20 : 16)), texts, dots, steps }
}
