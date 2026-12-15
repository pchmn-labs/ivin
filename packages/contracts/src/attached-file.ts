export const MAX_ATTACHED_FILE_BYTES = 50 * 1024 * 1024

export interface AttachedFile {
  // The copy beside the database, which the agent reads.
  readonly path: string
  readonly bytes: number
}

export type AttachedFilePart =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "file"; readonly file: AttachedFile }

// The copy's name holds no `<` or line break, so the block ends at the first `<`.
// The folders may hold a `<` (a custom profile path); the copy's own name never does.
const BLOCK = /<attached-file bytes="(\d+)">([^\n]+?)<\/attached-file>/g

export const attachedFileBlock = ({ path, bytes }: AttachedFile) =>
  `<attached-file bytes="${bytes}">${path}</attached-file>`

export const attachedFileName = (path: string) => path.slice(path.search(/[^/\\]*$/))

export const splitAttachedFiles = (text: string): ReadonlyArray<AttachedFilePart> => {
  const parts: Array<AttachedFilePart> = []
  let at = 0
  for (const match of text.matchAll(BLOCK)) {
    if (match.index > at) parts.push({ type: "text", text: text.slice(at, match.index) })
    parts.push({ type: "file", file: { path: match[2]!, bytes: Number(match[1]) } })
    at = match.index + match[0].length
  }
  if (at < text.length) parts.push({ type: "text", text: text.slice(at) })
  return parts
}

export const withAttachedFileLabels = (text: string): string =>
  splitAttachedFiles(text)
    .map((part) => (part.type === "file" ? `[${attachedFileName(part.file.path)}]` : part.text))
    .join("")
