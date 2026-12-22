const MINUTE = 60_000

export const workingFor = (sinceMs: number, nowMs: number): string => {
  const minutes = Math.floor((nowMs - sinceMs) / MINUTE)
  if (minutes < 1) return "Working"
  if (minutes < 60) return `Working for ${minutes}m`
  return `Working for ${Math.floor(minutes / 60)}h ${minutes % 60}m`
}
