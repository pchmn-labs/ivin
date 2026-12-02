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

const METER = /^Current (.+?): (\d+)% used(?: · (resets .+?))?(?: \(([^)]*)\))?$/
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

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const RESET =
  /^resets (?:([A-Za-z]{3})\w* (\d{1,2})(?:,? (\d{4}))?,? at )?(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i

interface WallTime {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
}

const wallTimeIn = (timeZone: string | undefined, at: number): WallTime => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(at)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value)
  return {
    year: part("year"),
    month: part("month") - 1,
    day: part("day"),
    hour: part("hour"),
    minute: part("minute"),
  }
}

const asUtc = (t: WallTime) => Date.UTC(t.year, t.month, t.day, t.hour, t.minute)

// The instant a wall time names in a time zone; the second pass settles a DST change in between.
const instantOf = (time: WallTime, timeZone: string | undefined) => {
  let instant = asUtc(time)
  for (let pass = 0; pass < 2; pass++) instant += asUtc(time) - asUtc(wallTimeIn(timeZone, instant))
  return instant
}

// The report gives no year, or no day when the reset is today: take the date nearest to `now`.
export const resetTime = (meter: UsageMeter, now: number): number | undefined => {
  const match = meter.reset === undefined ? null : RESET.exec(meter.reset)
  if (!match) return undefined
  let timeZone = meter.timeZone
  try {
    wallTimeIn(timeZone, now)
  } catch {
    timeZone = undefined
  }
  const today = wallTimeIn(timeZone, now)
  const [, monthName, day, year, hour, minute, half] = match
  const month = monthName === undefined ? today.month : MONTHS.indexOf(monthName.toLowerCase())
  if (month < 0) return undefined
  const time = {
    month,
    day: day === undefined ? today.day : Number(day),
    hour: (Number(hour) % 12) + (half!.toLowerCase() === "pm" ? 12 : 0),
    minute: minute === undefined ? 0 : Number(minute),
  }
  const years = year === undefined ? [today.year - 1, today.year, today.year + 1] : [Number(year)]
  const candidates = years.map((y) => instantOf({ ...time, year: y }, timeZone))
  return candidates.reduce((best, c) => (Math.abs(c - now) < Math.abs(best - now) ? c : best))
}

// "in 2d 3h 5m"; undefined once the reset has passed.
export const timeUntilReset = (meter: UsageMeter, now: number): string | undefined => {
  const at = resetTime(meter, now)
  if (at === undefined || at <= now) return undefined
  const left = Math.ceil((at - now) / MINUTE) * MINUTE
  const units = [
    [Math.floor(left / DAY), "d"],
    [Math.floor((left % DAY) / HOUR), "h"],
    [Math.floor((left % HOUR) / MINUTE), "m"],
  ] as const
  return `in ${units
    .filter(([count]) => count > 0)
    .map(([count, unit]) => `${count}${unit}`)
    .join(" ")}`
}
