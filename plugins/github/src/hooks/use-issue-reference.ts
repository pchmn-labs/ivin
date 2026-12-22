import { useCallback, useEffect, useSyncExternalStore } from "react"
import { useRunServerCommand } from "@ivin/plugin-api/ui"
import type { FoundReference } from "../rules/issue-reference.ts"

const KEEP_FOR = 5 * 60_000
const RETRY_AFTER = 60_000
const MAX_ENTRIES = 200

interface Entry {
  readonly reference: FoundReference | null
  readonly at: number
  readonly keepFor: number
}

const entries = new Map<string, Entry>()
const loading = new Set<string>()
const listeners = new Map<string, Set<() => void>>()

const subscribe = (key: string, listener: () => void) => {
  const forKey = listeners.get(key) ?? new Set()
  forKey.add(listener)
  listeners.set(key, forKey)
  return () => {
    forKey.delete(listener)
    if (forKey.size === 0 && listeners.get(key) === forKey) listeners.delete(key)
  }
}

const remember = (key: string, entry: Entry) => {
  entries.delete(key)
  entries.set(key, entry)
  if (entries.size <= MAX_ENTRIES) return
  // A key still drawn keeps its entry: its reader would show nothing and not ask again.
  for (const old of entries.keys()) if (!listeners.has(old)) return void entries.delete(old)
}

// Null until the server answers, and for a number that is not the repository's or a URL gh cannot read.
export const useIssueReference = (sessionId: string, target: number | string | null) => {
  const run = useRunServerCommand()
  const key = `${sessionId} ${target}`
  const subscribeToKey = useCallback((listener: () => void) => subscribe(key, listener), [key])
  const entry = useSyncExternalStore(subscribeToKey, () => entries.get(key))
  useEffect(() => {
    if (target === null || loading.has(key)) return
    const known = entries.get(key)
    if (known !== undefined && Date.now() - known.at < known.keepFor) return
    loading.add(key)
    const args =
      typeof target === "number" ? { sessionId, number: target } : { sessionId, url: target }
    void run("github.reference", args).then((result) => {
      loading.delete(key)
      // A failed lookup keeps the last answer and asks again sooner.
      remember(
        key,
        "value" in result
          ? { reference: result.value as FoundReference | null, at: Date.now(), keepFor: KEEP_FOR }
          : { reference: known?.reference ?? null, at: Date.now(), keepFor: RETRY_AFTER },
      )
      for (const listener of listeners.get(key) ?? []) listener()
    })
  }, [key, sessionId, target, run])
  return entry?.reference ?? null
}
