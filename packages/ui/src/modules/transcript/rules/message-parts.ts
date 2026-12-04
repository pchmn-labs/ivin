import type { ImageRef } from "@ivin/contracts/transcript"
import { splitPastes } from "@ivin/contracts/pasted-text"

export type MessagePart<I extends ImageRef = ImageRef> =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "image"; readonly image: I }
  | { readonly type: "paste"; readonly text: string }

const MARKER = /\[Image #(\d+)\]/g

export const imageMarker = (number: number) => `[Image #${number}]`

export const withoutImageMarkers = (text: string) =>
  splitPastes(text)
    .map((part) => (part.type === "text" ? part.text.replace(MARKER, "") : ""))
    .join("")

export const messageParts = <I extends ImageRef>(
  text: string,
  images: ReadonlyArray<I>,
): ReadonlyArray<MessagePart<I>> =>
  splitPastes(text).flatMap((part) =>
    part.type === "paste" ? [part] : imageParts(part.text, images),
  )

const imageParts = <I extends ImageRef>(
  text: string,
  images: ReadonlyArray<I>,
): ReadonlyArray<MessagePart<I>> => {
  const parts: Array<MessagePart<I>> = []
  let at = 0
  for (const match of text.matchAll(MARKER)) {
    if (match.index > at) parts.push({ type: "text", text: text.slice(at, match.index) })
    const image = images.find((candidate) => candidate.number === Number(match[1]))
    parts.push(image ? { type: "image", image } : { type: "text", text: match[0] })
    at = match.index + match[0].length
  }
  if (at < text.length) parts.push({ type: "text", text: text.slice(at) })
  return parts
}

// What the user reads in a message: its text and its pasted texts, with no image marker.
export const copiedText = (text: string, images: ReadonlyArray<ImageRef>): string =>
  messageParts(text, images)
    .flatMap((part) => (part.type === "image" ? [] : [part.text]))
    .join("")
    .trim()
