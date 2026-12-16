import type { Session } from "@ivin/contracts/session"
import { rankNames, type CommandChoice } from "@ivin/plugin-api/ui"
import type { SessionHistory } from "../../session/rules/session-history.ts"
import type { Command } from "./command.ts"

export const RECENT_COUNT = 3
export const RECENT_SESSION_COUNT = 3
export const SESSION_MATCH_LIMIT = 5
export const COMMAND_MATCH_LIMIT = 5

const CORE_GROUP_ORDER = ["Session", "Composer", "Tabs", "Files", "Editor", "Changes"]
const LAST_GROUP = "App"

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

export type PaletteScope =
  | { readonly kind: "both" }
  | { readonly kind: "commands" }
  | { readonly kind: "sessions"; readonly projectPath: string | null }

export interface PaletteChip {
  readonly id: string
  readonly label: string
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

// Backspace in the empty field widens the search one step at a time.
export const widenScope = (scope: PaletteScope): PaletteScope => {
  if (scope.kind === "sessions") {
    return scope.projectPath === null ? { kind: "both" } : { kind: "sessions", projectPath: null }
  }
  return scope.kind === "commands" ? { kind: "both" } : scope
}

export const paletteChips = (
  scope: PaletteScope,
  projectName: string | null,
): ReadonlyArray<PaletteChip> => {
  if (scope.kind === "commands") return [{ id: "commands", label: "Commands" }]
  if (scope.kind === "sessions")
    return [
      { id: "sessions", label: "Sessions" },
      ...(scope.projectPath !== null
        ? [{ id: `project:${scope.projectPath}`, label: projectName ?? scope.projectPath }]
        : []),
    ]
  return []
}

const byActivity = (a: Session, b: Session) =>
  b.lastActivityAt.epochMilliseconds - a.lastActivityAt.epochMilliseconds

// Archived ones and those being archived are left out, most recent first.
export const visibleSessions = (
  sessions: ReadonlyArray<Session>,
  archiving: ReadonlyArray<string> = [],
): ReadonlyArray<Session> =>
  sessions
    .filter((session) => session.archivedAt === null && !archiving.includes(session.id))
    .toSorted(byActivity)

export const scopeSessions = (
  sessions: ReadonlyArray<Session>,
  projectPath: string | null,
): ReadonlyArray<Session> =>
  projectPath === null
    ? sessions
    : sessions.filter((session) => session.projectPath === projectPath)

export const recentSessions = (
  sessions: ReadonlyArray<Session>,
  history: SessionHistory,
  limit = RECENT_SESSION_COUNT,
): ReadonlyArray<Session> => {
  const byId = new Map(sessions.map((session) => [session.id, session]))
  const seen = new Set<string>()
  const recent: Array<Session> = []
  for (let index = history.index; index >= 0 && recent.length < limit; index--) {
    const id = history.entries[index]
    if (id === undefined || seen.has(id)) continue
    seen.add(id)
    const session = byId.get(id)
    if (session !== undefined) recent.push(session)
  }
  return recent
}

export const rankedSessions = (
  sessions: ReadonlyArray<Session>,
  query: string,
  limit?: number,
): ReadonlyArray<{ readonly session: Session; readonly match: ReadonlyArray<number> }> => {
  const ranked = rankNames(sessions, (session) => session.title, query).map(({ item, match }) => ({
    session: item,
    match,
  }))
  return limit === undefined ? ranked : ranked.slice(0, limit)
}
