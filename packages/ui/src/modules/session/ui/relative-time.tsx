import type { RelativeTimeProps } from "@ivin/plugin-api/ui"
import { useNow } from "@ivin/plugin-api/ui"
import { relativeTime } from "../rules/relative-time.ts"

export function RelativeTime({ at }: RelativeTimeProps) {
  const now = useNow(30_000)
  return (
    <time dateTime={new Date(at.epochMilliseconds).toISOString()}>
      {relativeTime(at.epochMilliseconds, now)}
    </time>
  )
}
