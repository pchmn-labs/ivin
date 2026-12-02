import { useEffect, useRef, useSyncExternalStore } from "react"
import { useRunServerCommand } from "@ivin/plugin-api/ui"
import type { IssueAnnotationData } from "@ivin/plugin-api/ui"

const KEEP_FOR = 5 * 60_000

export interface IssueLookup {
  readonly title: string
  readonly state: NonNullable<IssueAnnotationData["state"]>
}

interface Entry {
  readonly issue: IssueLookup | null
  readonly at: number
}

const entries = new Map<string, Entry>()
const loading = new Set<string>()
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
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
  const latest = useRef(run)
  useEffect(() => {
    latest.current = run
  })
  const key = `${sessionId} ${url}`
  const entry = useSyncExternalStore(subscribe, () => entries.get(key))
  useEffect(() => {
    if (!needed || loading.has(key)) return
    const known = entries.get(key)
    if (known !== undefined && Date.now() - known.at < KEEP_FOR) return
    loading.add(key)
    void latest.current("github.reference", { sessionId, url }).then((result) => {
      loading.delete(key)
      if (!("value" in result)) return
      entries.set(key, { issue: readIssue(result.value), at: Date.now() })
      for (const listener of listeners) listener()
    })
  }, [key, sessionId, url, needed])
  return entry?.issue ?? null
}
