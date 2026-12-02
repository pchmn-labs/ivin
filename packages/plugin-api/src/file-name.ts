export type EntryNameProblem = "empty" | "separator"

// Null when `name` can name one file or folder.
export const entryNameProblem = (name: string): EntryNameProblem | null => {
  if (name.trim() === "" || name === "." || name === "..") return "empty"
  return /[/\\\0]/.test(name) ? "separator" : null
}

// `name copy.ext`, then `name copy 2.ext`, `name copy 3.ext`…: the first the folder does not hold.
// A folder, and a name that is only a dot-prefix (`.env`), take the suffix at the end.
export const freeCopyName = (
  name: string,
  kind: "file" | "folder",
  taken: ReadonlySet<string>,
): string => {
  const dot = name.lastIndexOf(".")
  const split = kind === "file" && dot > 0 ? dot : name.length
  const stem = name.slice(0, split)
  const extension = name.slice(split)
  for (let n = 1; ; n++) {
    const candidate = `${stem} copy${n === 1 ? "" : ` ${n}`}${extension}`
    if (!taken.has(candidate)) return candidate
  }
}

// A paste into a folder that holds `name` already gets a copy name; otherwise it keeps its own.
export const pasteName = (
  name: string,
  kind: "file" | "folder",
  taken: ReadonlySet<string>,
): string => (taken.has(name) ? freeCopyName(name, kind, taken) : name)
