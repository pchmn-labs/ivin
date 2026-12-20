import type { UsageMeter } from "@ivin/plugin-api/ui"

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
// Antigravity's form, in this machine's time zone, which its abbreviation names: "resets 2026-12-27 20:35 CET".
const DATED_RESET = /^resets (\d{4})-(\d{2})-(\d{2}) (\d{1,2}):(\d{2})(?: [A-Z]{2,5})?$/
const RESET =
  /^resets (?:([A-Za-z]{3})\w* (\d{1,2})(?:,? (\d{4}))?,? at )?(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i

interface WallTime {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
}

const formatters = new Map<string, Intl.DateTimeFormat | null>()

// null for a time zone this machine doesn't know.
const formatterFor = (timeZone: string) => {
  if (!formatters.has(timeZone)) {
    let formatter: Intl.DateTimeFormat | null = null
    try {
      formatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
      })
    } catch {}
    formatters.set(timeZone, formatter)
  }
  return formatters.get(timeZone) ?? null
}

const wallTimeAt = (formatter: Intl.DateTimeFormat, at: number): WallTime => {
  const parts = formatter.formatToParts(at)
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

const instantOf = (time: WallTime, formatter: Intl.DateTimeFormat) => {
  let instant = asUtc(time)
  // A second pass settles a DST change between the guess and the answer.
  for (let pass = 0; pass < 2; pass++)
    instant += asUtc(time) - asUtc(wallTimeAt(formatter, instant))
  return instant
}

const resetTime = (meter: UsageMeter, now: number): number | undefined => {
  const dated = meter.reset === undefined ? null : DATED_RESET.exec(meter.reset)
  if (dated) {
    const [, year, month, day, hour, minute] = dated.map(Number)
    return instantOf(
      { year: year!, month: month! - 1, day: day!, hour: hour!, minute: minute! },
      formatterFor(Intl.DateTimeFormat().resolvedOptions().timeZone)!,
    )
  }
  const match = meter.reset === undefined ? null : RESET.exec(meter.reset)
  if (!match) return undefined
  const formatter =
    (meter.timeZone !== undefined && formatterFor(meter.timeZone)) ||
    formatterFor(Intl.DateTimeFormat().resolvedOptions().timeZone)!
  const today = wallTimeAt(formatter, now)
  const [, monthName, day, year, hour, minute, half] = match
  const time = {
    hour: (Number(hour) % 12) + (half!.toLowerCase() === "pm" ? 12 : 0),
    minute: minute === undefined ? 0 : Number(minute),
  }
  if (monthName === undefined) {
    const at = instantOf({ ...today, ...time }, formatter)
    // With no date, Claude means the next time the clock shows this hour.
    return at > now ? at : instantOf({ ...today, ...time, day: today.day + 1 }, formatter)
  }
  const month = MONTHS.indexOf(monthName.toLowerCase())
  if (month < 0) return undefined
  // With no year, a "Jan 1" read in December is next year's.
  const years = year === undefined ? [today.year - 1, today.year, today.year + 1] : [Number(year)]
  return years
    .map((y) => instantOf({ ...time, year: y, month, day: Number(day) }, formatter))
    .reduce((best, at) => (Math.abs(at - now) < Math.abs(best - now) ? at : best))
}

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
