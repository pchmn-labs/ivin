// `ps -o pid=,rss=` prints one `<pid> <kilobytes>` line per process still running.
export const parseRssByPid = (output: string): ReadonlyMap<number, number> => {
  const kilobytes = new Map<number, number>()
  for (const line of output.split("\n")) {
    const [pid, rss] = line
      .trim()
      .split(/\s+/)
      .map((field) => Number.parseInt(field, 10))
    if (pid !== undefined && rss !== undefined && !Number.isNaN(pid) && !Number.isNaN(rss))
      kilobytes.set(pid, rss)
  }
  return kilobytes
}
