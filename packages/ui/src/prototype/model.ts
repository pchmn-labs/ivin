import type { Keybinding } from "@ivin/contracts/keybinding"
import { useMemo, useState } from "react"
import { coreCommands } from "../modules/command/atoms/commands.ts"
import type { Command } from "../modules/command/rules/command.ts"
import { coreKeybindings } from "../modules/keybinding/atoms/keybindings.ts"
import {
  eventKeys,
  formatKey,
  normalizeKey,
  type PressedKey,
} from "../modules/keybinding/rules/key.ts"

export const platform = { mac: /Mac|iPhone|iPad/.test(navigator.platform) }

const pluginCommands: ReadonlyArray<Command> = [
  {
    id: "github.openPullRequest",
    title: "Open the session's pull request",
    pluginId: "github",
    group: "GitHub",
  },
  {
    id: "github.copyPullRequestLink",
    title: "Copy the pull request link",
    pluginId: "github",
    group: "GitHub",
  },
  { id: "browser.open", title: "Open a browser view", pluginId: "browser", group: "Browser" },
]

const commands = [...coreCommands, ...pluginCommands]
const defaults: ReadonlyArray<Keybinding> = [
  ...coreKeybindings,
  { key: "mod+shift+g", command: "github.openPullRequest", when: null },
]

const GROUP_ORDER = ["Session", "Composer", "Tabs", "Files", "Editor", "Changes", "App"]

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
  sheet: "In a sheet",
  windowView: "In a view over the window",
}

const SHORT_AREA_NAMES: Readonly<Record<string, string>> = {
  composer: "Composer",
  editor: "Editor",
  tree: "File tree",
  sessionList: "Session list",
  archivedSessions: "Archived sessions",
  allChanges: "All changes",
  changes: "Changes",
  terminal: "Terminal",
  settings: "Settings",
  sheet: "Sheet",
  windowView: "View over the window",
}

export const shortAreaName = (when: string | null) =>
  when === null ? null : (SHORT_AREA_NAMES[when] ?? when)

export const areaName = (when: string | null) => (when === null ? null : (AREA_NAMES[when] ?? when))

const TYPING_SAFE_AREAS = new Set(["tree", "sessionList", "archivedSessions"])

export interface KeyOfCommand {
  readonly key: string
  readonly when: string | null
  // The file's entry for a key the user added; null for a default key.
  readonly entry: Keybinding | null
  readonly sequence: boolean
}

export interface CommandRow {
  readonly command: Command
  readonly keys: ReadonlyArray<KeyOfCommand>
  readonly defaultKeys: ReadonlyArray<string>
  readonly area: string | null
  readonly changed: boolean
}

export type Outcome =
  | { readonly kind: "done" }
  | { readonly kind: "refused"; readonly message: string }
  | { readonly kind: "conflict"; readonly other: string; readonly replace: () => void }

export const keyLabel = (key: string) =>
  key.includes(" ")
    ? key
        .split(" ")
        .map((part) => formatKey(part, platform))
        .join(" ")
    : formatKey(key, platform)

const MODIFIER_ONLY = new Set(["Meta", "Shift", "Control", "Alt", "CapsLock", "Fn"])

export const isModifier = (key: string) => MODIFIER_ONLY.has(key)

// What is held so far, as the key caps write it: the modifiers alone until a key joins them.
export const heldLabel = (event: PressedKey): string => {
  if (!isModifier(event.key)) return keyLabel(recordedKey(event)!)
  const mods = platform.mac
    ? [event.ctrlKey && "⌃", event.altKey && "⌥", event.shiftKey && "⇧", event.metaKey && "⌘"]
    : [
        event.ctrlKey && "Ctrl+",
        event.shiftKey && "Shift+",
        event.altKey && "Alt+",
        event.metaKey && "Super+",
      ]
  return mods.filter(Boolean).join("")
}

// The key a keydown names, written as keybindings.json writes it; null for a modifier alone.
export const recordedKey = (event: PressedKey): string | null => {
  if (MODIFIER_ONLY.has(event.key)) return null
  const forms = eventKeys(event)
  const physical = event.altKey && /^(Key|Digit)/.test(event.code)
  const form = physical ? forms.at(-1)! : forms[0]!
  return form.replace(platform.mac ? /\bmeta\b/ : /\bctrl\b/, "mod")
}

const typesText = (key: string) => {
  const parts = key.split("+")
  const last = parts.at(-1)!
  const modified = parts.some((part) => ["mod", "ctrl", "alt", "meta"].includes(part))
  return !modified && (last.length === 1 || last === "space")
}

const sameKey = (a: string, b: string) =>
  (normalizeKey(a, platform) ?? a) === (normalizeKey(b, platform) ?? b)

export function useKeybindingsModel() {
  const [user, setUser] = useState<ReadonlyArray<Keybinding>>([
    { key: "enter", command: "-composer.send", when: "composer" },
    { key: "mod+enter", command: "composer.send", when: "composer" },
    { key: "mod+b", command: "sidebar.toggle", when: null },
    { key: "mod+k mod+s", command: "settings.open", when: null },
  ])

  const rows = useMemo(() => {
    const removed = (key: string, command: string, when: string | null) =>
      user.some((u) => u.command === `-${command}` && sameKey(u.key, key) && u.when === when)
    return commands.map((command): CommandRow => {
      const own = defaults.filter((d) => d.command === command.id)
      const keys: Array<KeyOfCommand> = [
        ...own
          .filter((d) => !removed(d.key, d.command, d.when))
          .map((d) => ({ key: d.key, when: d.when, entry: null, sequence: false })),
        ...user
          .filter((u) => u.command === command.id)
          .map((u) => ({ key: u.key, when: u.when, entry: u, sequence: u.key.includes(" ") })),
      ]
      return {
        command,
        keys,
        defaultKeys: own.map((d) => d.key),
        area: own[0]?.when ?? null,
        changed: user.some((u) => u.command === command.id || u.command === `-${command.id}`),
      }
    })
  }, [user])

  const holderOf = (key: string, when: string | null, except: string) =>
    rows.find(
      (row) =>
        row.command.id !== except &&
        row.keys.some((k) => !k.sequence && k.when === when && sameKey(k.key, key)),
    )

  const removeEdits = (list: ReadonlyArray<Keybinding>, row: CommandRow, old: KeyOfCommand) =>
    old.entry !== null
      ? list.filter((u) => u !== old.entry)
      : [...list, { key: old.key, command: `-${row.command.id}`, when: old.when }]

  const record = (row: CommandRow, old: KeyOfCommand | null, key: string): Outcome => {
    const when = old?.when ?? row.area
    if (typesText(key) && (when === null || !TYPING_SAFE_AREAS.has(when))) {
      return {
        kind: "refused",
        message: `${keyLabel(key)} alone would stop you typing it. Hold ${platform.mac ? "⌘, ⌃ or ⌥" : "Ctrl or Alt"} with it.`,
      }
    }
    const apply = (list: ReadonlyArray<Keybinding>) => {
      const without = old === null ? list : removeEdits(list, row, old)
      return [...without, { key, command: row.command.id, when }]
    }
    const holder = holderOf(key, when, row.command.id)
    if (holder === undefined) {
      setUser(apply)
      return { kind: "done" }
    }
    return {
      kind: "conflict",
      other: holder.command.title,
      replace: () =>
        setUser((list) => {
          const taken = holder.keys.find((k) => k.when === when && sameKey(k.key, key))!
          return apply(removeEdits(list, holder, taken))
        }),
    }
  }

  const remove = (row: CommandRow, old: KeyOfCommand) =>
    setUser((list) => removeEdits(list, row, old))

  const reset = (row: CommandRow) =>
    setUser((list) =>
      list.filter((u) => u.command !== row.command.id && u.command !== `-${row.command.id}`),
    )

  return { rows, record, remove, reset }
}

export type KeybindingsModel = ReturnType<typeof useKeybindingsModel>

export const groupRows = (rows: ReadonlyArray<CommandRow>, query: string) => {
  const q = query.trim().toLowerCase()
  const matches = (row: CommandRow) =>
    q === "" ||
    row.command.title.toLowerCase().includes(q) ||
    row.keys.some((k) => keyLabel(k.key).toLowerCase().includes(q) || k.key.includes(q))
  const groups = new Map<string, Array<CommandRow>>()
  for (const row of rows.filter(matches)) {
    groups.set(row.command.group, [...(groups.get(row.command.group) ?? []), row])
  }
  const rank = (group: string) => {
    const index = GROUP_ORDER.indexOf(group)
    return index === -1 ? GROUP_ORDER.length : index
  }
  return [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
}
