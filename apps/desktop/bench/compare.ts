export type VersionName = "before" | "after"
export type Unit =
  | "ms"
  | "ms per minute"
  | "% of a core"
  | "MB"
  | "fps"
  | "per second"
  | "files"
  | "processes"

export const groupNames = ["speed", "idle", "sessions", "memory"] as const
export type GroupName = (typeof groupNames)[number]

export interface Options {
  readonly before: string
  readonly after: string
  readonly profile: boolean
  readonly only: ReadonlyArray<GroupName>
}

export const usage = `Usage: pnpm bench <before> <after> [--profile] [--only ${groupNames.join(",")}]`

export const parseOptions = (args: ReadonlyArray<string>): Options | string => {
  const refs: string[] = []
  let profile = false
  let only: ReadonlyArray<GroupName> = groupNames
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (arg === "--profile") profile = true
    else if (arg === "--only") {
      const names = (args[++i] ?? "").split(",")
      const known = groupNames.filter((name) => names.includes(name))
      if (known.length !== names.length) return `Unknown measures: ${names.join(",")}\n${usage}`
      only = known
    } else if (arg.startsWith("-")) return `Unknown option: ${arg}\n${usage}`
    else refs.push(arg)
  }
  const [before, after] = refs
  if (before === undefined || after === undefined || refs.length > 2) return usage
  if (profile && !only.includes("sessions")) return `--profile needs the "sessions" measures`
  return { before, after, profile, only }
}

export interface Measure {
  readonly name: string
  readonly unit: Unit
  // Read once from files, so it has no spread and any difference is real.
  readonly exact: boolean
  readonly before: number[]
  readonly after: number[]
}

export class Results {
  readonly measures = new Map<string, Measure>()

  add(version: VersionName, name: string, unit: Unit, value: number, exact = false): void {
    const measure = this.measures.get(name) ?? { name, unit, exact, before: [], after: [] }
    this.measures.set(name, measure)
    measure[version].push(value)
  }
}

export const median = (values: ReadonlyArray<number>): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

export const percentile = (values: ReadonlyArray<number>, share: number): number => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!
}

// The smallest difference each unit can show, for runs that happen to agree exactly.
const resolution: Record<Unit, number> = {
  ms: 1,
  "ms per minute": 20,
  "% of a core": 1,
  MB: 1,
  fps: 1,
  "per second": 1,
  files: 0,
  processes: 0,
}

export interface Comparison {
  readonly before: number
  readonly after: number
  readonly difference: number
  readonly spread: number
  readonly verdict: "real" | "noise" | "too few runs"
}

// With fewer, two runs that agree by chance would make any difference look real.
const MIN_RUNS = 4

export const compare = (measure: Measure): Comparison => {
  const before = median(measure.before)
  const after = median(measure.after)
  const range = (values: ReadonlyArray<number>) => Math.max(...values) - Math.min(...values)
  const spread = measure.exact
    ? 0
    : Math.max(range(measure.before), range(measure.after), resolution[measure.unit])
  const difference = after - before
  const runs = Math.min(measure.before.length, measure.after.length)
  const verdict =
    !measure.exact && runs < MIN_RUNS
      ? "too few runs"
      : Math.abs(difference) > spread
        ? "real"
        : "noise"
  return { before, after, difference, spread, verdict }
}

const format = (value: number): string =>
  Math.abs(value) >= 100 || Number.isInteger(value) ? String(Math.round(value)) : value.toFixed(1)

const row = (measure: Measure): ReadonlyArray<string> => {
  const label = `${measure.name} (${measure.unit})`
  // A failed measure can leave one version without a value.
  if (measure.before.length === 0 || measure.after.length === 0) {
    const only = (values: ReadonlyArray<number>) =>
      values.length > 0 ? format(median(values)) : "-"
    return [label, only(measure.before), only(measure.after), "-", "-"]
  }
  const { before, after, difference, spread, verdict } = compare(measure)
  const share = before === 0 ? "" : ` (${format((difference / before) * 100)}%)`
  const shown =
    difference === 0 && measure.exact
      ? "none"
      : verdict !== "real"
        ? verdict
        : `${difference > 0 ? "+" : ""}${format(difference)}${share}`
  return [label, format(before), format(after), shown, measure.exact ? "exact" : format(spread)]
}

export const table = (measures: Iterable<Measure>): string => {
  const rows = [
    ["Measure", "Before", "After", "Difference", "Spread between runs"],
    ...[...measures].map(row),
  ]
  const widths = rows[0]!.map((_, column) =>
    Math.max(...rows.map((cells) => cells[column]!.length)),
  )
  const line = (cells: ReadonlyArray<string>) =>
    `| ${cells.map((cell, i) => (i === 0 ? cell.padEnd(widths[i]!) : cell.padStart(widths[i]!))).join(" | ")} |`
  const rule = `|${widths.map((width, i) => (i === 0 ? "-".repeat(width + 2) : `${"-".repeat(width + 1)}:`)).join("|")}|`
  return [line(rows[0]!), rule, ...rows.slice(1).map(line)].join("\n")
}
