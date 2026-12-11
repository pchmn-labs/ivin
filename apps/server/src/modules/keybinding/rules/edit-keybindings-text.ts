import type { Keybinding, KeybindingEdit, KeybindingsFileProblem } from "@ivin/contracts/keybinding"
import { parseJsoncTree, withJsoncEdit } from "../../../shared/rules/jsonc-text.ts"
import { readKeybindingsText } from "./read-keybindings-file.ts"

const entryOf = ({ key, command, when }: Keybinding) =>
  when === null ? { key, command } : { key, command, when }

const same = (a: Keybinding, b: Keybinding) =>
  a.key === b.key && a.command === b.command && a.when === b.when

// jsonc-parser's own removal also takes the comments up to the next entry.
const withoutEntry = (text: string, index: number) => {
  const parsed = parseJsoncTree(text)
  const node = parsed.ok ? parsed.root?.children?.[index] : undefined
  if (node === undefined) return text
  let start = node.offset
  let end = node.offset + node.length
  const comma = /^[ \t]*,/.exec(text.slice(end))
  if (comma === null) {
    const before = /,\s*$/.exec(text.slice(0, start))
    return before === null
      ? text.slice(0, start) + text.slice(end)
      : text.slice(0, before.index) + text.slice(end)
  }
  end += comma[0].length
  const lineStart = text.lastIndexOf("\n", start - 1) + 1
  if (/^[ \t]*$/.test(text.slice(lineStart, start))) {
    const rest = /^[ \t]*(\/\/[^\n]*)?\r?\n/.exec(text.slice(end))
    if (rest !== null) return text.slice(0, lineStart) + text.slice(end + rest[0].length)
  }
  end += /^[ \t]*/.exec(text.slice(end))![0].length
  return text.slice(0, start) + text.slice(end)
}

const applyEdit = (
  text: string,
  entries: ReadonlyArray<Keybinding>,
  edit: KeybindingEdit,
): string => {
  switch (edit._tag) {
    case "add":
      return withJsoncEdit(text, [entries.length], entryOf(edit.keybinding), {
        isArrayInsertion: true,
      })
    case "remove": {
      const index = entries.findIndex((entry) => same(entry, edit.keybinding))
      return index === -1 ? text : withoutEntry(text, index)
    }
    case "replace": {
      const index = entries.findIndex((entry) => same(entry, edit.keybinding))
      if (index === -1) return applyEdit(text, entries, { _tag: "add", keybinding: edit.with })
      // Field by field, so a comment inside the entry stays.
      const fields = ["key", "command", "when"] as const
      return fields.reduce(
        (edited, field) =>
          edit.keybinding[field] === edit.with[field]
            ? edited
            : withJsoncEdit(edited, [index, field], edit.with[field] ?? undefined),
        text,
      )
    }
    case "reset": {
      const owned = new Set([edit.command, `-${edit.command}`])
      return entries.reduceRight(
        (edited, entry, index) => (owned.has(entry.command) ? withoutEntry(edited, index) : edited),
        text,
      )
    }
  }
}

// Edits only the entries the edits name, so the rest of the file, comments included, stays as it was.
export const editKeybindingsText = (
  original: string | null,
  edits: ReadonlyArray<KeybindingEdit>,
):
  | { readonly ok: true; readonly text: string }
  | ({ readonly ok: false } & KeybindingsFileProblem) => {
  const empty = original === null || original.trim() === ""
  let text = empty ? "[]\n" : original
  for (const edit of edits) {
    const read = readKeybindingsText(text)
    if ("problem" in read) return { ok: false, ...read.problem }
    text = applyEdit(text, read.keybindings, edit)
  }
  return { ok: true, text }
}
