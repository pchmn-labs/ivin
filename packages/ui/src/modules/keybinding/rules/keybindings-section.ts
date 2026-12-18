import type {
  Keybinding,
  KeybindingEdit,
  KeybindingsFileInvalid,
  KeybindingsFileUnavailable,
} from "@ivin/contracts/keybinding"
import type { Command } from "../../command/rules/command.ts"
import { eventKeys, formatKey, normalizeKey, type Platform, type PressedKey } from "./key.ts"
import { KEYBINDINGS_FILE, fileProblemText } from "./problem-message.ts"
import { isOnPlatform, type PlatformKeybinding } from "./resolve-keybindings.ts"

const AREA_NAMES: Readonly<Record<string, string>> = {
  composer: "In the composer",
  editor: "In the editor",
  tree: "In the file tree",
  sessionList: "In the session list",
  archivedSessions: "In archived sessions",
  allChanges: "In All changes",
  changes: "In Changes",
  terminal: "In the terminal",
  settings: "In the settings",
  windowView: "In a view over the window",
}

export const areaName = (when: string | null): string | null =>
  when === null ? null : (AREA_NAMES[when] ?? `In ${when}`)

// Where a plain letter is not typed into a field, so it can run a command.
const NO_TYPING_AREAS = new Set(["tree", "sessionList", "archivedSessions"])

const REMOVAL = "-"

export interface KeyOfCommand {
  // As keybindings.json writes it.
  readonly key: string
  readonly when: string | null
  // The file's entry for a key the user added; null for a default key.
  readonly entry: Keybinding | null
  // A sequence such as "mod+k mod+s", which the app does not handle yet.
  readonly sequence: boolean
}

export interface CommandRow {
  readonly command: Command
  readonly keys: ReadonlyArray<KeyOfCommand>
  // The area a recorded key takes.
  readonly area: string | null
  readonly changed: boolean
}

const sameKey = (a: string, b: string, platform: Platform) => {
  const na = normalizeKey(a, platform)
  return na !== null && na === normalizeKey(b, platform)
}

const isSequence = (key: string) => /\s/.test(key.trim())

export const commandRows = ({
  commands,
  defaults,
  user,
  platform,
}: {
  readonly commands: ReadonlyArray<Command>
  readonly defaults: ReadonlyArray<PlatformKeybinding>
  readonly user: ReadonlyArray<Keybinding>
  readonly platform: Platform
}): ReadonlyArray<CommandRow> => {
  const removed = (d: Keybinding) =>
    user.some(
      (u) =>
        u.command === `${REMOVAL}${d.command}` &&
        sameKey(u.key, d.key, platform) &&
        (u.when === null || u.when === d.when),
    )
  return commands.map((command) => {
    const own = defaults.filter((d) => d.command === command.id && isOnPlatform(d, platform))
    return {
      command,
      keys: [
        ...own
          .filter((d) => !removed(d))
          .map((d) => ({ key: d.key, when: d.when, entry: null, sequence: false })),
        ...user
          .filter((u) => u.command === command.id)
          .map((u) => ({ key: u.key, when: u.when, entry: u, sequence: isSequence(u.key) })),
      ],
      area: own[0]?.when ?? null,
      changed: user.some(
        (u) => u.command === command.id || u.command === `${REMOVAL}${command.id}`,
      ),
    }
  })
}

export const keyLabel = (key: string, platform: Platform): string =>
  key
    .trim()
    .split(/\s+/)
    .map((part) => formatKey(part, platform))
    .join(" ")

const MODIFIERS = new Set(["Meta", "Shift", "Control", "Alt", "AltGraph", "CapsLock", "Fn"])

export const isModifierKey = (key: string): boolean => MODIFIERS.has(key)

// The key a keydown names, as keybindings.json writes it; null for a modifier alone.
export const recordedKey = (pressed: PressedKey, platform: Platform): string | null => {
  if (isModifierKey(pressed.key)) return null
  const forms = eventKeys(pressed)
  // Option changes the character typed on macOS, so the key's own letter names it.
  const physical = pressed.altKey && /^(Key|Digit)/.test(pressed.code)
  const form = physical ? forms.at(-1)! : forms[0]!
  return form.replace(platform.mac ? /\bmeta\b/ : /\bctrl\b/, "mod")
}

// What is held so far, as a key cap writes it: the modifiers alone until a key joins them.
export const heldLabel = (pressed: PressedKey, platform: Platform): string => {
  const key = recordedKey(pressed, platform)
  if (key !== null) return keyLabel(key, platform)
  const held = platform.mac
    ? [
        pressed.ctrlKey && "⌃",
        pressed.altKey && "⌥",
        pressed.shiftKey && "⇧",
        pressed.metaKey && "⌘",
      ]
    : [
        pressed.ctrlKey && "Ctrl+",
        pressed.shiftKey && "Shift+",
        pressed.altKey && "Alt+",
        pressed.metaKey && "Super+",
      ]
  return held.filter(Boolean).join("")
}

const typesText = (key: string) => {
  const parts = key.split("+")
  const last = parts.at(-1)!
  return (
    !parts.some((part) => ["mod", "ctrl", "alt", "meta"].includes(part)) &&
    (last.length === 1 || last === "space")
  )
}

// Null when `key` may run a command in `when`.
export const refusal = (key: string, when: string | null, platform: Platform): string | null =>
  typesText(key) && (when === null || !NO_TYPING_AREAS.has(when))
    ? `${keyLabel(key, platform)} alone would stop you typing it. Hold ${platform.mac ? "⌘, ⌃ or ⌥" : "Ctrl or Alt"} with it.`
    : null

// Recording a key the command already has in `when` changes nothing.
export const hasKey = (
  row: CommandRow,
  key: string,
  when: string | null,
  platform: Platform,
): boolean => row.keys.some((k) => k.when === when && sameKey(k.key, key, platform))

export interface Holder {
  readonly row: CommandRow
  readonly key: KeyOfCommand
}

// The other command `key` already runs in `when`; the same key elsewhere does not count.
export const holderOf = (
  rows: ReadonlyArray<CommandRow>,
  key: string,
  when: string | null,
  except: string,
  platform: Platform,
): Holder | null => {
  for (const row of rows) {
    if (row.command.id === except) continue
    const held = row.keys.find(
      (k) => !k.sequence && k.when === when && sameKey(k.key, key, platform),
    )
    if (held !== undefined) return { row, key: held }
  }
  return null
}

const entryOf = (key: string, command: string, when: string | null): Keybinding => ({
  key,
  command,
  when,
})

export const removeEdits = (row: CommandRow, old: KeyOfCommand): ReadonlyArray<KeybindingEdit> =>
  old.entry !== null
    ? [{ _tag: "remove", keybinding: old.entry }]
    : [{ _tag: "add", keybinding: entryOf(old.key, `${REMOVAL}${row.command.id}`, old.when) }]

// `old` is the key being changed, or null to add one; `taken` is the other command's key to free.
export const recordEdits = (
  row: CommandRow,
  old: KeyOfCommand | null,
  key: string,
  taken: Holder | null = null,
): ReadonlyArray<KeybindingEdit> => {
  const when = old?.when ?? row.area
  const recorded = entryOf(key, row.command.id, when)
  const freed = taken === null ? [] : removeEdits(taken.row, taken.key)
  if (old?.entry != null)
    return [...freed, { _tag: "replace", keybinding: old.entry, with: recorded }]
  return [
    ...freed,
    ...(old === null ? [] : removeEdits(row, old)),
    { _tag: "add", keybinding: recorded },
  ]
}

export const resetEdits = (row: CommandRow): ReadonlyArray<KeybindingEdit> => [
  { _tag: "reset", command: row.command.id },
]

const CORE_GROUP_ORDER = ["Session", "Composer", "Tabs", "Files", "Editor", "Changes", "App"]

const groupRank = (group: string) => {
  const index = CORE_GROUP_ORDER.indexOf(group)
  return index === -1 ? CORE_GROUP_ORDER.length : index
}

// The core's groups in the palette's order, then each plugin's.
export const groupRows = (
  rows: ReadonlyArray<CommandRow>,
  query: string,
  platform: Platform,
): ReadonlyArray<readonly [group: string, rows: ReadonlyArray<CommandRow>]> => {
  const q = query.trim().toLowerCase()
  const matches = (row: CommandRow) =>
    q === "" ||
    row.command.title.toLowerCase().includes(q) ||
    row.command.id.toLowerCase().includes(q) ||
    row.keys.some(
      (k) => keyLabel(k.key, platform).toLowerCase().includes(q) || k.key.toLowerCase().includes(q),
    )
  const groups = new Map<string, Array<CommandRow>>()
  for (const row of rows.filter(matches)) {
    groups.set(row.command.group, [...(groups.get(row.command.group) ?? []), row])
  }
  return [...groups].sort(([a], [b]) => groupRank(a) - groupRank(b) || a.localeCompare(b))
}

const tagOf = (error: unknown): string | null =>
  typeof error === "object" && error !== null && "_tag" in error && typeof error._tag === "string"
    ? error._tag
    : null

export const editFailureMessage = (error: unknown): string => {
  if (tagOf(error) === "KeybindingsFileInvalid") {
    const { reason, entry } = error as KeybindingsFileInvalid
    return `Not saved: ${fileProblemText({ reason, entry })}. Fix it, then try again.`
  }
  if (tagOf(error) === "KeybindingsFileUnavailable") {
    const { action } = error as KeybindingsFileUnavailable
    return `Not saved: ivin could not ${action} ${KEYBINDINGS_FILE}. Check that it and its folder are accessible to you, then try again.`
  }
  return "The keybinding was not saved."
}
