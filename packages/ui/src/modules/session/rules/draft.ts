import type { Draft, DraftImage } from "@ivin/plugin-api/ui"
import { imageMarker, messageParts } from "../../transcript/rules/message-parts.ts"
import { pastedBlock, splitPastes } from "@ivin/contracts/pasted-text"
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
  splitPastes(draft.text).flatMap((part) => (part.type === "paste" ? [part.text] : []))

export const draftFiles = (draft: Draft): ReadonlyArray<AttachedFile> =>
  splitPastes(draft.text).flatMap((part) =>
    part.type === "paste"
      ? []
      : splitAttachedFiles(part.text).flatMap((piece) =>
          piece.type === "file" ? [piece.file] : [],
        ),
  )

const withoutPastes = (text: string) =>
  splitPastes(text)
    .map((part) => (part.type === "text" ? withoutAttachedFiles(part.text) : ""))
    .join("")

const withoutAttachedFiles = (text: string) =>
  splitAttachedFiles(text)
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("")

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
    const typed = withoutPastes(message.text)
    const unmarked = message.images.flatMap(({ number: old }) =>
      renumbered.has(old) && !typed.includes(imageMarker(old)) ? [old] : [],
    )
    const text = splitPastes(message.text)
      .map((part) =>
        part.type === "paste"
          ? pastedBlock(part.text)
          : splitAttachedFiles(part.text)
              .map((piece) =>
                piece.type === "file"
                  ? attachedFileBlock(piece.file)
                  : piece.text.replace(/\[Image #(\d+)\]/g, (marker, old: string) => {
                      const next = renumbered.get(Number(old))
                      return next === undefined ? "" : imageMarker(next)
                    }),
              )
              .join(""),
      )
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
