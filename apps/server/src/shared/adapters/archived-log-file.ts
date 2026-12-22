import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from "node:fs"
import { dirname } from "node:path"

export const archiveOf = (path: string) => `${path}.1`

// Past `maxBytes` the file becomes its archive, which replaces the older one.
export const appendToLog = (path: string, line: string, maxBytes: number) => {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  appendFileSync(path, `${line}\n`)
  if (statSync(path).size > maxBytes) renameSync(path, archiveOf(path))
}

// The archive's lines, then the file's.
export const readLog = (path: string): ReadonlyArray<string> =>
  [archiveOf(path), path]
    .flatMap((file) => {
      try {
        return readFileSync(file, "utf8").split("\n")
      } catch {
        return []
      }
    })
    .filter((line) => line !== "")
