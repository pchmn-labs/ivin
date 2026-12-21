export interface RecordingFile {
  readonly name: string
  readonly size: number
  readonly modifiedAt: number
}

// The least recently written first, until what stays fits in `limit`.
export const recordingsToDelete = (
  files: readonly RecordingFile[],
  limit: number,
): readonly string[] => {
  let total = files.reduce((sum, file) => sum + file.size, 0)
  const deleted: string[] = []
  for (const file of [...files].sort((a, b) => a.modifiedAt - b.modifiedAt)) {
    if (total <= limit) break
    deleted.push(file.name)
    total -= file.size
  }
  return deleted
}

// The end of `text` that fits in `limit` bytes, from the start of a line.
export const recordingTail = (text: Buffer, limit: number): Buffer => {
  if (text.length <= limit) return text
  const cut = text.indexOf(0x0a, text.length - limit)
  return cut === -1 ? Buffer.alloc(0) : text.subarray(cut + 1)
}
