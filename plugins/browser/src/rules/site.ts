const WEB_PROTOCOLS = new Set(["http:", "https:"])

export const normalizeHost = (host: string) => host.trim().toLowerCase()

export const hostOf = (url: string): string | null => {
  if (!URL.canParse(url)) return null
  const parsed = new URL(url)
  if (!WEB_PROTOCOLS.has(parsed.protocol) || parsed.hostname === "") return null
  return parsed.hostname.toLowerCase()
}

export const allowedHostsFromSetting = (value: unknown): ReadonlyArray<string> => {
  if (!Array.isArray(value)) return []
  const hosts: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue
    const raw = (item as { host?: unknown }).host
    if (typeof raw !== "string") continue
    const host = normalizeHost(raw)
    if (host === "" || seen.has(host)) continue
    seen.add(host)
    hosts.push(host)
  }
  return hosts
}

export const withAllowedHost = (
  existing: unknown,
  host: string,
): Array<{ readonly host: string }> => {
  const normalized = normalizeHost(host)
  const hosts = [...allowedHostsFromSetting(existing)]
  if (!hosts.includes(normalized)) hosts.push(normalized)
  return hosts.map((entry) => ({ host: entry }))
}

export const sessionPrefix = (sessionId: string) => `browser:${sessionId}\n`

// Extracts the trailing pageId from `browser:<sessionId>\n<url>\n<pageId>`, else the whole suffix after the session prefix.
export const pageIdOfKey = (sessionId: string, key: string): string => {
  const prefix = sessionPrefix(sessionId)
  const rest = key.startsWith(prefix) ? key.slice(prefix.length) : key
  const sep = rest.indexOf("\n")
  return sep >= 0 ? rest.slice(sep + 1) : rest
}
