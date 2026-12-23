import { withBlockLabels } from "@ivin/plugin-api/ui"
import type { Pin } from "./pins.ts"

const EXCERPT_LENGTH = 300

// Markdown read as plain text, for a list row.
const ATTACHED_FILE = /<attached-file[^>]*>(?:[^\n]*?[/\\])?([^<\n/\\]*)<\/attached-file>/

const cleaned = (text: string) =>
  text
    .replace(/\[Image #\d+\]/g, "")
    .replace(/^#+\s+/gm, "")
    .replace(/\*\*|__|`/g, "")

// A file's name is put back after the cleanup, which would strip `__` or `[Image #1]` from it.
export const plainText = (text: string) =>
  withBlockLabels(text)
    .split(ATTACHED_FILE)
    .map((piece, i) => (i % 2 === 1 ? `[${piece}]` : cleaned(piece)))
    .join("")
    .replace(/\s+/g, " ")
    .trim()

export const excerptOf = (text: string) => plainText(text).slice(0, EXCERPT_LENGTH)

export const pinText = (pin: Pin) => (pin.range ? plainText(pin.range.text) : (pin.excerpt ?? ""))
