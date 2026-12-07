import { useCallback, useSyncExternalStore } from "react"

// Where each page was last, and its title, so a view restored after a relaunch opens there.
interface PageRecord {
  readonly address: string
  readonly title: string
}

const STORAGE_KEY = "ivin.browser.pages"
const KEPT = 200

const parse = (stored: string | null): Map<string, PageRecord> => {
  try {
    const parsed: unknown = JSON.parse(stored ?? "[]")
    return new Map(Array.isArray(parsed) ? (parsed as Array<[string, PageRecord]>) : [])
  } catch {
    return new Map()
  }
}

let cache: { readonly stored: string | null; readonly records: Map<string, PageRecord> } | null =
  null
const listeners = new Set<() => void>()
// Parsed again only when the stored text changed, so a snapshot stays the same object meanwhile.
const all = () => {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (cache?.stored !== stored) cache = { stored, records: parse(stored) }
  return cache.records
}

const pageRecord = (key: string): PageRecord | undefined => all().get(key)

const recordPage = (key: string, record: PageRecord) => {
  const current = all().get(key)
  if (current?.address === record.address && current.title === record.title) return
  const next = new Map(all())
  // The most recent last, so the oldest go first once there are too many.
  next.delete(key)
  next.set(key, record)
  while (next.size > KEPT) next.delete(next.keys().next().value!)
  const stored = JSON.stringify([...next])
  cache = { stored, records: next }
  try {
    localStorage.setItem(STORAGE_KEY, stored)
  } catch {
    // A full storage only costs the restore after a relaunch.
  }
  for (const listener of listeners) listener()
}

export function usePageRecord(key: string): PageRecord | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => pageRecord(key),
  )
}

export function useRecordPage(key: string) {
  return useCallback((record: PageRecord) => recordPage(key, record), [key])
}
