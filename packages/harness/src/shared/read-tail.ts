import { open } from "node:fs/promises"

const TASK_OUTPUT_LIMIT = 65_536

// The last bytes of the file; a command that prints more than the limit shows its end.
export const readTail = async (path: string): Promise<string> => {
  const file = await open(path, "r")
  try {
    const { size } = await file.stat()
    const length = Math.min(size, TASK_OUTPUT_LIMIT)
    const buffer = Buffer.alloc(length)
    await file.read(buffer, 0, length, size - length)
    return buffer.toString("utf8")
  } finally {
    await file.close()
  }
}
