import { splitBlocks } from "@ivin/contracts/message-block"
import { splitAttachedFiles } from "@ivin/contracts/attached-file"

const MAX_LENGTH = 60
const IMAGE_MARKER = /\[Image #\d+\]/g

export const titleFromMessage = (text: string): string => {
  const typed = splitBlocks(text)
    .map((part) => (part.type === "text" ? part.text : " "))
    .join("")
  const unattached = splitAttachedFiles(typed)
    .map((part) => (part.type === "text" ? part.text : " "))
    .join("")
  const words = unattached.replace(IMAGE_MARKER, " ").replace(/[ \t]+/g, " ")
  const line =
    words
      .split("\n")
      .map((candidate) => candidate.trim())
      .find((candidate) => candidate !== "") ?? ""
  return line.length > MAX_LENGTH ? `${line.slice(0, MAX_LENGTH - 1).trimEnd()}…` : line
}
