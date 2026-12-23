import { splitBlocks } from "@ivin/contracts/message-block"
import { pastedBlock } from "@ivin/contracts/pasted-text"
import { quotedBlock } from "@ivin/contracts/quoted-text"
import type { ImageData } from "@ivin/contracts/transcript"
import type { UserMessage } from "../../../shared/harness-provider.ts"

const MARKER = /\[Image #(\d+)\]/g

const imageBlock = ({ mediaType, base64 }: ImageData) => ({
  type: "image",
  source: { type: "base64", media_type: mediaType, data: base64 },
})

// Claude Code reads an agent command only from the last block.
const agentCommandContent = ({ text, images }: Pick<UserMessage, "text" | "images">) => [
  ...images.flatMap((image) => [
    { type: "text", text: `[Image #${image.number}]` },
    imageBlock(image),
  ]),
  { type: "text", text },
]

const contentOf = ({ text, images }: UserMessage) => {
  if (images.length > 0 && text.trimStart().startsWith("/"))
    return agentCommandContent({ text, images })
  const byNumber = new Map(images.map((image) => [image.number, image]))
  const placed = new Set<ImageData>()
  const blocks: unknown[] = []
  let pending = ""
  for (const part of splitBlocks(text)) {
    if (part.type !== "text") {
      pending += part.type === "paste" ? pastedBlock(part.text) : quotedBlock(part.quote)
      continue
    }
    let at = 0
    for (const match of part.text.matchAll(MARKER)) {
      const image = byNumber.get(Number(match[1]))
      const end = match.index + match[0].length
      pending += part.text.slice(at, end)
      at = end
      if (!image || placed.has(image)) continue
      blocks.push({ type: "text", text: pending }, imageBlock(image))
      placed.add(image)
      pending = ""
    }
    pending += part.text.slice(at)
  }
  // Claude refuses an empty text block.
  if (pending !== "") blocks.push({ type: "text", text: pending })
  return [...images.filter((image) => !placed.has(image)).map(imageBlock), ...blocks]
}

export const userMessageLine = (message: UserMessage): string =>
  JSON.stringify({
    type: "user",
    // Claude Code names the message by it in its `command_lifecycle` lines.
    uuid: message.id,
    message: { role: "user", content: contentOf(message) },
  })
