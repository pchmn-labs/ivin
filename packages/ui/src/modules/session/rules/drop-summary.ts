import { isImageMediaType } from "./image-refusal.ts"

const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`

// Only the media types are readable while dragging; a folder counts as a file.
export const dropSummary = (types: ReadonlyArray<string>) => {
  const images = types.filter(isImageMediaType).length
  const files = types.length - images
  const parts = [images > 0 && counted(images, "image"), files > 0 && counted(files, "file")]
  const named = parts.filter((part) => part !== false)
  return named.length === 0 ? "files" : named.join(" and ")
}
