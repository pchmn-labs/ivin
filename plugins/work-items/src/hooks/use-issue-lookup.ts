import { useCallback, useEffect, useSyncExternalStore } from "react"
import { useRunServerCommand } from "@ivin/plugin-api/ui"
import type { IssueAnnotationData } from "@ivin/plugin-api/ui"

const KEEP_FOR = 5 * 60_000
const RETRY_AFTER = 60_000
const MAX_ENTRIES = 200

interface IssueLookup {
  readonly title: string
  readonly state: NonNullable<IssueAnnotationData["state"]>
}

interface Entry {
  readonly issue: IssueLookup | null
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

const readIssue = (value: unknown): IssueLookup | null => {
  if (typeof value !== "object" || value === null) return null
  const { kind, title, state } = value as Record<string, unknown>
  if (kind !== "issue" || typeof title !== "string") return null
  return state === "open" || state === "completed" || state === "not_planned"
    ? { title, state }
    : null
}

// For an issue the session does not link, so it has no annotation. Null until the forge's plugin answers.
export const useIssueLookup = (sessionId: string, url: string, needed: boolean) => {
  const run = useRunServerCommand()
  const key = `${sessionId} ${url}`
  const subscribeToKey = useCallback((listener: () => void) => subscribe(key, listener), [key])
  const entry = useSyncExternalStore(subscribeToKey, () => entries.get(key))
  useEffect(() => {
    if (!needed || loading.has(key)) return
    const known = entries.get(key)
    if (known !== undefined && Date.now() - known.at < known.keepFor) return
    loading.add(key)
    void run("github.reference", { sessionId, url }).then((result) => {
      loading.delete(key)
      // A failed lookup keeps the last answer and asks again sooner.
      remember(
        key,
        "value" in result
          ? { issue: readIssue(result.value), at: Date.now(), keepFor: KEEP_FOR }
          : { issue: known?.issue ?? null, at: Date.now(), keepFor: RETRY_AFTER },
      )
      for (const listener of listeners.get(key) ?? []) listener()
    })
  }, [key, sessionId, url, needed, run])
  return entry?.issue ?? null
}
