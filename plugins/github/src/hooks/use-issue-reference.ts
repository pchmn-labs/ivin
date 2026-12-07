import { useEffect, useRef, useSyncExternalStore } from "react"
import { useRunServerCommand } from "@ivin/plugin-api/ui"
import type { IssueReference } from "../rules/issue-reference.ts"

const KEEP_FOR = 5 * 60_000
const RETRY_AFTER = 60_000

export type FoundReference = IssueReference & { readonly otherRepository: boolean }

interface Entry {
  readonly reference: FoundReference | null
  readonly at: number
  readonly keepFor: number
}

const entries = new Map<string, Entry>()
const loading = new Set<string>()
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

// Null until the server answers, and for a number that is not the repository's or a URL gh cannot read.
export const useIssueReference = (sessionId: string, target: number | string | null) => {
  const run = useRunServerCommand()
  const latest = useRef(run)
  useEffect(() => {
    latest.current = run
  })
  const key = `${sessionId} ${target}`
  const entry = useSyncExternalStore(subscribe, () => entries.get(key))
  useEffect(() => {
    if (target === null || loading.has(key)) return
    const known = entries.get(key)
    if (known !== undefined && Date.now() - known.at < known.keepFor) return
    loading.add(key)
    const args =
      typeof target === "number" ? { sessionId, number: target } : { sessionId, url: target }
    void latest.current("github.reference", args).then((result) => {
      loading.delete(key)
      // A failed lookup keeps the last answer and asks again sooner.
      entries.set(
        key,
        "value" in result
          ? { reference: result.value as FoundReference | null, at: Date.now(), keepFor: KEEP_FOR }
          : { reference: known?.reference ?? null, at: Date.now(), keepFor: RETRY_AFTER },
      )
      for (const listener of listeners) listener()
    })
  }, [key, sessionId, target])
  return entry?.reference ?? null
}
