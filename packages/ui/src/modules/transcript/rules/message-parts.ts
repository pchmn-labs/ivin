import type { ImageRef } from "@ivin/contracts/transcript"
import { splitBlocks } from "@ivin/contracts/message-block"
import type { QuotedText } from "@ivin/contracts/quoted-text"
import {
  type AttachedFile,
  splitAttachedFiles,
  withAttachedFileLabels,
} from "@ivin/contracts/attached-file"
import { imageDataUrl } from "./image-url.ts"

export type MessagePart<I extends ImageRef = ImageRef> =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "image"; readonly image: I }
  | { readonly type: "paste"; readonly text: string }
  | { readonly type: "quote"; readonly quote: QuotedText }
  | { readonly type: "file"; readonly file: AttachedFile }

const MARKER = /\[Image #(\d+)\]/g

export const imageMarker = (number: number) => `[Image #${number}]`

export const withoutImageMarkers = (text: string) =>
  splitBlocks(text)
    .map((part) =>
      part.type === "text" ? withAttachedFileLabels(part.text).replace(MARKER, "") : "",
    )
    .join("")

export const messageParts = <I extends ImageRef>(
  text: string,
  images: ReadonlyArray<I>,
): ReadonlyArray<MessagePart<I>> =>
  splitBlocks(text).flatMap((part) =>
    part.type !== "text"
      ? [part]
      : splitAttachedFiles(part.text).flatMap((piece) =>
          piece.type === "file" ? [piece] : imageParts(piece.text, images),
        ),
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

const quotedLines = ({ text }: QuotedText) => text.replace(/^/gm, "> ")

const copiedPart = (part: MessagePart) => {
  if (part.type === "image") return ""
  if (part.type === "file") return part.file.path
  return part.type === "quote" ? quotedLines(part.quote) : part.text
}

// What the user reads in a message: its text, its quotes, its pasted texts and its files' paths, with no image marker.
export const copiedText = (text: string, images: ReadonlyArray<ImageRef>): string =>
  messageParts(text, images).map(copiedPart).join("").trim()

export const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

// `copiedText` for apps that take rich text: each image read (`base64` by id) where its marker was.
export const copiedHtml = (
  text: string,
  images: ReadonlyArray<ImageRef>,
  base64: ReadonlyMap<string, string>,
): string => {
  const body = messageParts(text.trim(), images)
    .map((part) => {
      if (part.type === "text" || part.type === "quote")
        return escapeHtml(copiedPart(part)).replace(/\n/g, "<br>")
      if (part.type === "paste") return `<pre>${escapeHtml(part.text)}</pre>`
      if (part.type === "file") return escapeHtml(part.file.path)
      const data = base64.get(part.image.id)
      if (data === undefined) return ""
      const src = imageDataUrl({ mediaType: part.image.mediaType, base64: data })
      return `<img src="${src}" alt="${imageMarker(part.image.number)}">`
    })
    .join("")
  return `<div style="white-space: pre-wrap">${body}</div>`
}
