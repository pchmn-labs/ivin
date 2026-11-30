// `ps -o rss=` prints kilobytes.
export const parseRssKilobytes = (output: string): number | null => {
  const kilobytes = Number.parseInt(output.trim(), 10)
  return Number.isNaN(kilobytes) ? null : kilobytes
}
