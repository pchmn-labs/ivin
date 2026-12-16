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

// The text Claude Code answers `/usage` with; null for any other text, so it shows as a message.
export const parseUsageReport = (text: string): UsageReport | null => {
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
