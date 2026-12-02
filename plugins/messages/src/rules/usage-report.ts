export interface UsageMeter {
  readonly label: string
  readonly percent: number
  readonly reset: string | undefined
}

export interface UsageGroup {
  readonly title: string
  readonly lines: ReadonlyArray<string>
}

export interface UsageReport {
  readonly meters: ReadonlyArray<UsageMeter>
  readonly groups: ReadonlyArray<UsageGroup>
}

const METER = /^Current (.+?): (\d+)% used(?: · (resets .+?))?(?: \([^)]*\))?$/
const GROUP_TITLE = /^Last \S+ · /

// "Current week (all models)" reads "Current week · all models".
const labelOf = (name: string) => `Current ${name.replace(/ \((.+)\)$/, " · $1")}`

// The text Claude Code answers `/usage` with; null for any other text, so it shows as a message.
export const parseUsageReport = (text: string): UsageReport | null => {
  const meters: UsageMeter[] = []
  const groups: { title: string; lines: string[] }[] = []
  for (const raw of text.split("\n")) {
    const line = raw.trim()
    const meter = METER.exec(line)
    if (meter) {
      meters.push({ label: labelOf(meter[1]!), percent: Number(meter[2]), reset: meter[3] })
    } else if (GROUP_TITLE.test(line)) {
      groups.push({ title: line, lines: [] })
    } else if (line !== "") {
      groups.at(-1)?.lines.push(line)
    }
  }
  // One quoted line in an ordinary answer is not a report: Claude's has a session and a week.
  return meters.length < 2 ? null : { meters, groups }
}
