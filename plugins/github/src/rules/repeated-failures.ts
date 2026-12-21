const QUIET_FOR = 24 * 60 * 60 * 1000

// A failure is logged when it first happens; the same line again within a day is left out.
export const onceADay = (log: (line: string) => void, now: () => number = Date.now) => {
  const loggedAt = new Map<string, number>()
  return (line: string) => {
    const at = now()
    const last = loggedAt.get(line)
    if (last !== undefined && at - last < QUIET_FOR) return
    for (const [known, time] of loggedAt) if (at - time >= QUIET_FOR) loggedAt.delete(known)
    loggedAt.set(line, at)
    log(line)
  }
}
