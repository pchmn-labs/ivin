import type { Draft, DraftImage } from "@ivin/plugin-api/ui"
import { imageMarker, messageParts } from "../../transcript/rules/message-parts.ts"
import { splitBlocks } from "@ivin/contracts/message-block"
import { pastedBlock } from "@ivin/contracts/pasted-text"
import { type QuotedText, quotedBlock } from "@ivin/contracts/quoted-text"
import {
  type AttachedFile,
  attachedFileBlock,
  splitAttachedFiles,
} from "@ivin/contracts/attached-file"

export const emptyDraft: Draft = { text: "", images: [] }

export const draftImages = (draft: Draft): ReadonlyArray<DraftImage> => {
  const marked = messageParts(draft.text, draft.images).flatMap((part) =>
    part.type === "image" ? [part.image] : [],
  )
  return [...new Set(marked)]
}

export const draftPastes = (draft: Draft): ReadonlyArray<string> =>
  splitBlocks(draft.text).flatMap((part) => (part.type === "paste" ? [part.text] : []))

export const draftFiles = (draft: Draft): ReadonlyArray<AttachedFile> =>
  splitBlocks(draft.text).flatMap((part) =>
    part.type !== "text"
      ? []
      : splitAttachedFiles(part.text).flatMap((piece) =>
          piece.type === "file" ? [piece.file] : [],
        ),
  )

const withoutBlocks = (text: string) =>
  splitBlocks(text)
    .map((part) => (part.type === "text" ? withoutAttachedFiles(part.text) : ""))
    .join("")

const withoutAttachedFiles = (text: string) =>
  splitAttachedFiles(text)
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("")

// On a line of its own, with an empty line below for the answer.
export const withQuote = (draft: Draft, quote: QuotedText): Draft => {
  const lead = draft.text === "" || draft.text.endsWith("\n") ? "" : "\n"
  return { ...draft, text: `${draft.text}${lead}${quotedBlock(quote)}\n` }
}

export const nextImageNumber = (lastImageNumber: number, draft: Draft) =>
  Math.max(lastImageNumber, ...draft.images.map((image) => image.number)) + 1

export interface UnreadMessage {
  readonly text: string
  // `image` is null when its file could not be read.
  readonly images: ReadonlyArray<{ readonly number: number; readonly image: DraftImage | null }>
}

// Unread images keep the number their message had; the draft's own markers and images win the clash.
export const withUnreadMessages = (
  draft: Draft,
  lastImageNumber: number,
  messages: ReadonlyArray<UnreadMessage>,
): Draft => {
  let number = nextImageNumber(lastImageNumber, draft)
  const added: Array<DraftImage> = []
  const texts = messages.map((message) => {
    const renumbered = new Map<number, number>()
    for (const { number: old, image } of message.images) {
      if (image === null) continue
      renumbered.set(old, number)
      added.push({ ...image, number: number++ })
    }
    const typed = withoutBlocks(message.text)
    const unmarked = message.images.flatMap(({ number: old }) =>
      renumbered.has(old) && !typed.includes(imageMarker(old)) ? [old] : [],
    )
    const text = splitBlocks(message.text)
      .map((part) => {
        if (part.type === "paste") return pastedBlock(part.text)
        if (part.type === "quote") return quotedBlock(part.quote)
        return splitAttachedFiles(part.text)
          .map((piece) =>
            piece.type === "file"
              ? attachedFileBlock(piece.file)
              : piece.text.replace(/\[Image #(\d+)\]/g, (marker, old: string) => {
                  const next = renumbered.get(Number(old))
                  return next === undefined ? "" : imageMarker(next)
                }),
          )
          .join("")
      })
      .join("")
    return [text, ...unmarked.map((old) => imageMarker(renumbered.get(old)!))]
      .filter((part) => part !== "")
      .join(" ")
  })
  const unread = texts.join("\n\n")
  return {
    text: draft.text === "" ? unread : `${unread}\n\n${draft.text}`,
    images: [...draft.images, ...added],
  }
}

export const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = ""
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  }
  return btoa(binary)
}

export const base64Bytes = (base64: string): number =>
  Math.floor((base64.length * 3) / 4) - (base64.match(/=+$/)?.[0].length ?? 0)
