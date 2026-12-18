import type {
  PluginSettingField,
  PluginSettingListItem,
  PluginSettingScalar,
} from "@ivin/contracts/setting"

// Null when the pattern is a valid JavaScript regex; an empty one is an item not written yet.
export const regexProblem = (pattern: string): string | null => {
  if (pattern === "") return null
  try {
    new RegExp(pattern)
    return null
  } catch (error) {
    const reason =
      String((error as Error).message)
        .split(": ")
        .at(-1) ?? ""
    return `Not a valid regex: ${reason.charAt(0).toLowerCase()}${reason.slice(1).replace(/\.$/, "")}.`
  }
}

const matches = (pattern: PluginSettingScalar | undefined, text: string) => {
  if (typeof pattern !== "string" || pattern === "" || regexProblem(pattern) !== null) return false
  return new RegExp(pattern).test(text)
}

// The index of the first item whose `field` matches `text`, as the plugin reading them does; -1 for none.
export const matchingItem = (
  items: ReadonlyArray<PluginSettingListItem>,
  field: string,
  text: string,
): number => items.findIndex((item) => matches(item[field], text))

export const newItem = (fields: ReadonlyArray<PluginSettingField>): PluginSettingListItem =>
  Object.fromEntries(
    fields.map((field) => [
      field.key,
      field.type === "boolean" ? false : field.type === "number" ? 0 : (field.values?.[0] ?? ""),
    ]),
  )

// Items have no id: two equal items get the same text with their rank among equals appended.
export const itemKeys = (items: ReadonlyArray<PluginSettingListItem>): ReadonlyArray<string> => {
  const seen = new Map<string, number>()
  return items.map((item) => {
    const text = JSON.stringify(item)
    const count = seen.get(text) ?? 0
    seen.set(text, count + 1)
    return `${text}#${count}`
  })
}

export const movedItem = <Item>(
  items: ReadonlyArray<Item>,
  from: number,
  to: number,
): ReadonlyArray<Item> => {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items
  const rest = items.filter((_, index) => index !== from)
  return [...rest.slice(0, to), items[from]!, ...rest.slice(to)]
}

// Where a dragged item lands, dropped before or after `target`.
export const dropIndex = (from: number, target: number, after: boolean): number => {
  const at = target + (after ? 1 : 0)
  return at > from ? at - 1 : at
}

export const replacedItem = (
  items: ReadonlyArray<PluginSettingListItem>,
  index: number,
  item: PluginSettingListItem,
): ReadonlyArray<PluginSettingListItem> =>
  index === items.length ? [...items, item] : items.map((old, at) => (at === index ? item : old))

export const fieldText = (field: PluginSettingField, value: PluginSettingScalar | undefined) =>
  field.type === "boolean" ? (value === true ? "On" : "Off") : String(value ?? "")

// A list saved from the page, shown until the file is read with it, since the file can still report
// an earlier save and the next edit would build on that.
export interface PendingList {
  readonly items: ReadonlyArray<PluginSettingListItem>
  readonly text: string
  // The file, as JSON, when the list was saved, and once its write ended.
  readonly over: string
  readonly settledOn: string | null
  // The file was read with another list since the save, so reading this one again is no echo of the old file.
  readonly changed: boolean
  // The lists this one replaced before the file held them: their echo is no change made outside the page.
  readonly earlier: ReadonlyArray<string>
}

export const pendingList = (
  items: ReadonlyArray<PluginSettingListItem>,
  written: string,
  replaced: PendingList | null = null,
): PendingList => ({
  items,
  text: JSON.stringify(items),
  over: written,
  settledOn: null,
  changed: false,
  earlier: replaced === null ? [] : [...replaced.earlier, replaced.text],
})

// Null once the file holds the list, or changed after the write ended, as when it failed or was edited meanwhile.
export const pendingAfter = (
  pending: PendingList | null,
  written: string,
  writing: boolean,
): PendingList | null => {
  if (pending === null) return null
  const changed = pending.changed || written !== pending.over
  if (pending.text === written && (changed || !writing)) return null
  const next = changed === pending.changed ? pending : { ...pending, changed }
  if (writing || next.earlier.includes(written)) return next
  if (next.settledOn === null) return { ...next, settledOn: written }
  return written === next.settledOn ? next : null
}
