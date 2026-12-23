import type { QuotedText } from "@ivin/contracts/quoted-text"
import { plainText } from "./message-marks.ts"

const EXCERPT_LENGTH = 120

export const quoteExcerpt = ({ text }: QuotedText) =>
  (plainText(text) || text.trim()).slice(0, EXCERPT_LENGTH)
