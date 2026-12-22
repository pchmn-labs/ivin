import type { AgentCommandListing, Session, UsageMeter, UsageReport } from "@ivin/plugin-api/ui"

// The last answer to `/usage` that ivin draws as limits, kept for the harness's account.
export interface LastRead {
  readonly text: string
  readonly readAt: number
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export const offersAccountUsage = (listing: AgentCommandListing) =>
  listing.kind === "listed" && listing.commands.some((command) => command.name === "usage")

export const lastReadKey = (harness: Session["harness"]) => `ivin.usage.last-read.${harness}`

export const fullestLimit = (report: UsageReport) =>
  report.rows
    .flat()
    .reduce<UsageMeter | undefined>(
      (fullest, meter) =>
        fullest === undefined || meter.percent > fullest.percent ? meter : fullest,
      undefined,
    )

export const decodeLastRead = (raw: string | null): LastRead | null => {
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== "object" || value === null) return null
    const { text, readAt } = value as Record<string, unknown>
    if (typeof text !== "string" || typeof readAt !== "number") return null
    return { text, readAt }
  } catch {
    return null
  }
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export const readAgo = (readAt: number, now: number) => {
  const elapsed = now - readAt
  if (elapsed < MINUTE) return "Read just now"
  if (elapsed < HOUR) return `Read ${Math.floor(elapsed / MINUTE)} min ago`
  if (elapsed < DAY) return `Read ${Math.floor(elapsed / HOUR)} h ago`
  return `Read ${Math.floor(elapsed / DAY)} d ago`
}

export const lastReadLines = (limit: UsageMeter, readAt: number, now: number) => [
  `${limit.label} · ${limit.percent}% used`,
  ...(limit.reset === undefined ? [] : [capitalize(limit.reset)]),
  readAgo(readAt, now),
]
