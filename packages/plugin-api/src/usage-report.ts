export interface UsageMeter {
  readonly label: string
  readonly percent: number
  readonly reset: string | undefined
  readonly timeZone: string | undefined
  readonly detail?: string
  // Describes the conversation the answer came from, not the account.
  readonly conversation?: boolean
}

export interface UsageTip {
  readonly share: number
  readonly text: string
}

export interface UsageTable {
  readonly title: string
  readonly rows: ReadonlyArray<{ readonly name: string; readonly share: number }>
}

export interface UsageGroup {
  readonly title: string
  readonly tips: ReadonlyArray<UsageTip>
  readonly tables: ReadonlyArray<UsageTable>
  readonly other: ReadonlyArray<string>
}

export interface UsageReport {
  readonly meters: ReadonlyArray<UsageMeter>
  readonly groups: ReadonlyArray<UsageGroup>
}

// Newer Claude Code puts the time spent in the period before the reset: "· day 3 of 7 · resets …".
const METER =
  /^Current (.+?): (\d+)% used(?: · (?!resets )[^·]+?)*(?: · (resets .+?))?(?: \(([^)]*)\))?$/
const GROUP_TITLE = /^Last \S+ · /
const TIP = /^(\d+)%\s+(.+)$/
const TABLE = /^Top (.+?): (.+)$/
const ROW = /^(.+) (\d+)%$/

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const tableOf = (title: string, list: string): UsageTable | null => {
  const rows: UsageTable["rows"][number][] = []
  for (const part of list.split(", ")) {
    const row = ROW.exec(part)
    if (!row) return null
    rows.push({ name: row[1]!, share: Number(row[2]) })
  }
  return { title: capitalize(title), rows }
}

// "Current week (all models)" reads "Current week · all models".
const labelOf = (name: string) => `Current ${name.replace(/ \((.+)\)$/, " · $1")}`

const parseClaudeUsage = (text: string): UsageReport | null => {
  const meters: UsageMeter[] = []
  const groups: { title: string; tips: UsageTip[]; tables: UsageTable[]; other: string[] }[] = []
  for (const raw of text.split("\n")) {
    const line = raw.trim()
    const meter = METER.exec(line)
    if (meter) {
      meters.push({
        label: labelOf(meter[1]!),
        percent: Number(meter[2]),
        reset: meter[3],
        timeZone: meter[4],
      })
    } else if (GROUP_TITLE.test(line)) {
      groups.push({ title: line, tips: [], tables: [], other: [] })
    } else if (line !== "") {
      const group = groups.at(-1)
      if (!group) continue
      const tip = TIP.exec(line)
      const table = TABLE.exec(line)
      const parsed = table ? tableOf(table[1]!, table[2]!) : null
      if (tip) group.tips.push({ share: Number(tip[1]), text: tip[2]! })
      else if (parsed) group.tables.push(parsed)
      else group.other.push(line)
    }
  }
  // One quoted line in an ordinary answer is not a report: Claude's has a session and a week.
  return meters.length < 2 ? null : { meters, groups }
}

const AGY_GROUP = /^- \*\*(.+)\*\*$/
// agy gives what is left: "Weekly Limit Remaining: 82% (resets 2026-12-27 20:35 CET)".
const AGY_LIMIT = /^- (.+?) Limit Remaining: (\d+)%(?: \((resets .+)\))?$/
const AGY_CONTEXT = /^- Context: (\d+) \/ (\d+) tokens \((\d+)%\)$/
const AGY_TOTAL = /^- Total tokens: (\d+)$/

const count = (digits: string) => Number(digits).toLocaleString("en-US")

const parseAntigravityUsage = (text: string): UsageReport | null => {
  // An answer that only quotes some "Limit Remaining" lines stays a message.
  if (!/^### Quota$/m.test(text)) return null
  const limits: UsageMeter[] = []
  let context: UsageMeter | undefined
  let total: string | undefined
  let group: string | undefined
  for (const raw of text.split("\n")) {
    const line = raw.trim()
    const title = AGY_GROUP.exec(line)
    const limit = AGY_LIMIT.exec(line)
    const tokens = AGY_CONTEXT.exec(line)
    if (title) group = title[1]
    else if (limit && group !== undefined) {
      const name = `${capitalize(limit[1]!.toLowerCase())} limit`
      limits.push({
        label: `${name} · ${group}`,
        percent: Math.max(0, 100 - Number(limit[2])),
        reset: limit[3],
        timeZone: undefined,
      })
    } else if (tokens) {
      context = {
        label: "Context",
        percent: Number(tokens[3]),
        reset: undefined,
        timeZone: undefined,
        detail: `${count(tokens[1]!)} of ${count(tokens[2]!)} tokens`,
        conversation: true,
      }
    } else total = AGY_TOTAL.exec(line)?.[1] ?? total
  }
  if (limits.length < 2) return null
  const session =
    context && total !== undefined
      ? { ...context, detail: `${context.detail} · ${count(total)} in the session` }
      : context
  return { meters: session ? [session, ...limits] : limits, groups: [] }
}

// The text Claude Code or Antigravity answers `/usage` with; null for any other text, so it shows as a message.
export const parseUsageReport = (text: string): UsageReport | null =>
  parseClaudeUsage(text) ?? parseAntigravityUsage(text)
