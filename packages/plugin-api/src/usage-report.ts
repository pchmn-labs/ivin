export interface UsageMeter {
  readonly label: string
  readonly percent: number
  readonly reset: string | undefined
  readonly timeZone: string | undefined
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
  // Each row is drawn as its own card: Antigravity gives one per model group.
  readonly rows: ReadonlyArray<ReadonlyArray<UsageMeter>>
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
  return meters.length < 2 ? null : { rows: [meters], groups }
}

const AGY_GROUP = /^- \*\*(.+)\*\*$/
// agy gives what is left: "Weekly Limit Remaining: 82% (resets 2026-12-27 20:35 CET)".
const AGY_LIMIT = /^- (.+?) Limit Remaining: (\d+)%(?: \((resets .+)\))?$/
// Its time is this machine's wall clock, so dropping the zone keeps the same instant.
const AGY_RESET = /^resets \d{4}-(\d{2})-(\d{2}) (\d{1,2}):(\d{2})(?: [A-Z]{2,5})?$/
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

// Claude's form: "resets Dec 27 at 8:35pm".
const claudeReset = (reset: string) => {
  const match = AGY_RESET.exec(reset)
  if (!match) return reset
  const [month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number]
  const clock = `${hour % 12 || 12}${minute === 0 ? "" : `:${String(minute).padStart(2, "0")}`}`
  return `resets ${MONTHS[month - 1]} ${day} at ${clock}${hour < 12 ? "am" : "pm"}`
}

// Its "Session" section is left out: the composer status already shows the context.
const parseAntigravityUsage = (text: string): UsageReport | null => {
  // An answer that only quotes some "Limit Remaining" lines stays a message.
  if (!/^### Quota$/m.test(text)) return null
  const rows: UsageMeter[][] = []
  let group: string | undefined
  for (const raw of text.split("\n")) {
    const line = raw.trim()
    const title = AGY_GROUP.exec(line)
    const limit = AGY_LIMIT.exec(line)
    if (title) {
      group = title[1]
      rows.push([])
    } else if (limit && group !== undefined) {
      rows.at(-1)!.push({
        // The meter's label is cut to its width: the limit's kind comes first.
        label: `${capitalize(limit[1]!.toLowerCase())} · ${group.replace(/ models$/i, "")}`,
        percent: Math.max(0, 100 - Number(limit[2])),
        reset: limit[3] === undefined ? undefined : claudeReset(limit[3]),
        timeZone: undefined,
      })
    }
  }
  // agy lists the weekly limit first; the hourly one, nearer its reset, reads first.
  const sorted = rows
    .filter((row) => row.length > 0)
    .map((row) => row.toSorted((a, b) => hourlyFirst(a) - hourlyFirst(b)))
  return sorted.flat().length < 2 ? null : { rows: sorted, groups: [] }
}

const hourlyFirst = (meter: UsageMeter) => (/^[^·]*hour/i.test(meter.label) ? 0 : 1)

// The text Claude Code or Antigravity answers `/usage` with; null for any other text, so it shows as a message.
export const parseUsageReport = (text: string): UsageReport | null =>
  parseClaudeUsage(text) ?? parseAntigravityUsage(text)

// A limit this full may stop the agent soon, so it draws in amber, then in red.
export const usageTone = (percent: number): "attention" | "danger" | undefined =>
  percent >= 80 ? "danger" : percent >= 60 ? "attention" : undefined
