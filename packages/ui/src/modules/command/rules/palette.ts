import { rankNames, type CommandChoice } from "@ivin/plugin-api/ui"
import type { Command } from "./command.ts"

export const RECENT_COUNT = 3

const CORE_GROUP_ORDER = ["Session", "Composer", "Tabs", "Files", "Editor", "Changes"]
const LAST_GROUP = "App"

// The group of the commands that act on a keybinding area.
const AREA_GROUPS: Readonly<Record<string, string>> = {
  composer: "Composer",
  editor: "Editor",
  allChanges: "Changes",
  tree: "Files",
  archivedSessions: "Session",
  settings: "App",
  terminal: "Terminal",
}

export interface PaletteRow {
  // Unique in the list: a recent command shows twice.
  readonly id: string
  readonly command: Command
  readonly match: ReadonlyArray<number>
  readonly caption?: { readonly label: string; readonly note?: string }
}

export const recordRecent = (recent: ReadonlyArray<string>, commandId: string) =>
  [commandId, ...recent.filter((id) => id !== commandId)].slice(0, RECENT_COUNT)

// `areas` closest to the focus first.
export const focusGroup = (areas: ReadonlyArray<string>): string | null =>
  areas.map((area) => AREA_GROUPS[area]).find((group) => group !== undefined) ?? null

const groupRank = (group: string) => {
  const core = CORE_GROUP_ORDER.indexOf(group)
  if (core !== -1) return [0, core] as const
  return group === LAST_GROUP ? ([2, 0] as const) : ([1, 0] as const)
}

const compareGroups = (a: string, b: string) => {
  const [ra, ia] = groupRank(a)
  const [rb, ib] = groupRank(b)
  return ra - rb || ia - ib || a.localeCompare(b)
}

export const paletteRows = ({
  commands,
  recent,
  focused,
  query,
}: {
  // The commands the palette lists, in the order they were declared.
  readonly commands: ReadonlyArray<Command>
  readonly recent: ReadonlyArray<string>
  readonly focused: string | null
  readonly query: string
}): ReadonlyArray<PaletteRow> => {
  if (query.trim() !== "")
    return rankNames(commands, (c) => c.title, query).map(({ item, match }) => ({
      id: item.id,
      command: item,
      match,
    }))
  const recentRows = recent
    .map((id) => commands.find((c) => c.id === id))
    .filter((c) => c !== undefined)
    .map((command, index) => ({
      id: `recent:${command.id}`,
      command,
      match: [],
      ...(index === 0 && { caption: { label: "Recently used" } }),
    }))
  const groups = [...new Set(commands.map((c) => c.group))].sort(
    (a, b) => Number(b === focused) - Number(a === focused) || compareGroups(a, b),
  )
  const groupRows = groups.flatMap((group) =>
    commands
      .filter((c) => c.group === group)
      .map((command, index) => ({
        id: command.id,
        command,
        match: [],
        ...(index === 0 && {
          caption: {
            label: group,
            ...(group === focused && { note: "where the focus was" }),
          },
        }),
      })),
  )
  return [...recentRows, ...groupRows]
}

export const choiceRows = (
  choices: ReadonlyArray<CommandChoice>,
  query: string,
): ReadonlyArray<{ readonly choice: CommandChoice; readonly match: ReadonlyArray<number> }> =>
  rankNames(choices, (c) => c.label, query).map(({ item, match }) => ({ choice: item, match }))
