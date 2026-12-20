import type { AgentCommandListing, Session, UsageMeter, UsageReport } from "@ivin/plugin-api/ui"

// The fullest limit of the last answer to `/usage`, kept for the harness's account.
export interface LastRead {
  readonly label: string
  readonly percent: number
  readonly reset: string | null
  readonly readAt: number
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export const offersAccountUsage = (listing: AgentCommandListing) =>
  listing.kind === "listed" && listing.commands.some((command) => command.name === "usage")

export const lastReadKey = (harness: Session["harness"]) => `ivin.usage.last-read.${harness}`

export const fullestLimit = (report: UsageReport, readAt: number): LastRead | null => {
  const top = report.rows
    .flat()
    .reduce<UsageMeter | undefined>(
      (fullest, meter) =>
        fullest === undefined || meter.percent > fullest.percent ? meter : fullest,
      undefined,
    )
  return top === undefined
    ? null
    : { label: top.label, percent: top.percent, reset: top.reset ?? null, readAt }
}

export const decodeLastRead = (raw: string | null): LastRead | null => {
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== "object" || value === null) return null
    const { label, percent, reset, readAt } = value as Record<string, unknown>
    if (typeof label !== "string" || typeof percent !== "number" || typeof readAt !== "number")
      return null
    return { label, percent, reset: typeof reset === "string" ? reset : null, readAt }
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

export const lastReadLines = (lastRead: LastRead, now: number) => [
  `${lastRead.label} · ${lastRead.percent}% used`,
  ...(lastRead.reset === null ? [] : [capitalize(lastRead.reset)]),
  readAgo(lastRead.readAt, now),
]
