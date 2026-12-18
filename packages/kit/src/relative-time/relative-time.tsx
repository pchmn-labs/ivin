import type { RelativeTimeProps } from "../types.ts"
import { relativeTime } from "./relative-time-rule.ts"
import { useNow } from "./use-now.ts"

const millisecondsOf = (at: RelativeTimeProps["at"]) =>
  typeof at === "number" ? at : at instanceof Date ? at.getTime() : at.epochMilliseconds

export function RelativeTime({ at }: RelativeTimeProps) {
  const now = useNow(30_000)
  const then = millisecondsOf(at)
  // An unparsed date string gives NaN, which toISOString throws on.
  if (!Number.isFinite(then)) return null
  return <time dateTime={new Date(then).toISOString()}>{relativeTime(then, now)}</time>
}
