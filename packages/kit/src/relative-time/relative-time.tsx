import type { RelativeTimeProps } from "../types.ts"
import { relativeTime } from "./relative-time-rule.ts"
import { useNow } from "./use-now.ts"

const millisecondsOf = (at: RelativeTimeProps["at"]) =>
  typeof at === "number" ? at : at instanceof Date ? at.getTime() : at.epochMilliseconds

export function RelativeTime({ at }: RelativeTimeProps) {
  const now = useNow(30_000)
  const then = millisecondsOf(at)
  const date = new Date(then)
  // NaN, or a time beyond Date's range, makes toISOString throw.
  if (Number.isNaN(date.getTime())) return null
  return <time dateTime={date.toISOString()}>{relativeTime(then, now)}</time>
}
