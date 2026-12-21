import { fileName } from "./file-name.ts"
import type { LineRange } from "./file-link.ts"

export const linesText = (lines: LineRange | undefined): string =>
  lines === undefined
    ? ""
    : lines.start === lines.end
      ? `:${lines.start}`
      : `:${lines.start}-${lines.end}`

const parentFolders = (path: string) =>
  path
    .split("/")
    .slice(0, -1)
    .filter((part) => part !== "")

const withFolders = (path: string, depth: number) => {
  const folders = parentFolders(path)
  return [...folders.slice(folders.length - Math.min(depth, folders.length)), fileName(path)].join(
    "/",
  )
}

// Each path's name, with as many parent folders as it takes to tell apart paths of the same name.
export const chipLabels = (paths: Iterable<string>): ReadonlyMap<string, string> => {
  const byName = new Map<string, Array<string>>()
  for (const path of new Set(paths)) {
    const name = fileName(path)
    byName.set(name, [...(byName.get(name) ?? []), path])
  }
  const labels = new Map<string, string>()
  for (const same of byName.values()) {
    const deepest = Math.max(...same.map((path) => parentFolders(path).length))
    let texts = same.map((path) => withFolders(path, 0))
    for (let depth = 1; new Set(texts).size < same.length && depth <= deepest; depth++)
      texts = same.map((path) => withFolders(path, depth))
    // `/a/b.ts` outside the working folder and `a/b.ts` inside it differ only by their slash.
    if (new Set(texts).size < same.length) texts = same
    same.forEach((path, i) => labels.set(path, texts[i]!))
  }
  return labels
}
