import type { SettingsFileInvalid } from "@ivin/contracts/setting"
import { findNodeAtLocation } from "jsonc-parser/lib/esm/main.js" // Its default UMD build breaks once bundled.
import { parseJsoncTree, withJsoncEdit } from "../../../shared/rules/jsonc-text.ts"

type Refusal = Pick<SettingsFileInvalid, "reason" | "parseError">

const nestedObject = (keys: readonly string[], value: unknown): unknown =>
  keys.reduceRight((inner, key) => ({ [key]: inner }), value)

// Edits the value in place, so the rest of the file stays byte for byte as it was.
export const editSettingsText = (
  original: string | null,
  path: string,
  value: unknown,
): { readonly ok: true; readonly text: string } | ({ readonly ok: false } & Refusal) => {
  if (original === null || original.trim() === "") {
    return { ok: true, text: `${JSON.stringify(nestedObject(path.split("."), value), null, 2)}\n` }
  }
  const text = original
  const parsed = parseJsoncTree(text)
  if (!parsed.ok) return { ok: false, reason: "notJson", parseError: parsed.parseError }
  const { root } = parsed
  if (root?.type !== "object") return { ok: false, reason: "notAnObject", parseError: null }

  const keys = path.split(".")
  // A section that holds something else than an object is replaced by one with the value.
  const blocked = keys.findIndex((_, index) => {
    const node = findNodeAtLocation(root, keys.slice(0, index + 1))
    return index < keys.length - 1 && node !== undefined && node.type !== "object"
  })
  const [at, set] =
    blocked === -1
      ? [keys, value]
      : [keys.slice(0, blocked + 1), nestedObject(keys.slice(blocked + 1), value)]
  return { ok: true, text: withJsoncEdit(text, at, set) }
}
