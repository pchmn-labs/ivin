import { open, readdir, readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"

export const AGY_BRAIN = join(homedir(), ".gemini", "antigravity-cli", "brain")

export const readJson = async (path: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown
  } catch {
    return null
  }
}

export const listJson = async (folder: string): Promise<string[]> => {
  try {
    return (await readdir(folder)).filter((name) => name.endsWith(".json"))
  } catch {
    return []
  }
}

// The complete lines written after `offset`, and the offset after the last of them.
export const linesAfter = async (path: string, offset: number) => {
  let file
  try {
    file = await open(path, "r")
  } catch {
    return { lines: [], offset }
  }
  try {
    const { size } = await file.stat()
    if (size <= offset) return { lines: [], offset }
    const buffer = Buffer.alloc(size - offset)
    await file.read(buffer, 0, buffer.length, offset)
    const end = buffer.lastIndexOf(0x0a)
    if (end === -1) return { lines: [], offset }
    const lines = buffer
      .subarray(0, end)
      .toString("utf8")
      .split("\n")
      .filter((line) => line !== "")
    return { lines, offset: offset + end + 1 }
  } finally {
    await file.close()
  }
}
