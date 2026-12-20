import { useSyncExternalStore } from "react"
import type { Session } from "@ivin/plugin-api/ui"
import { type LastRead, decodeLastRead, lastReadKey } from "./rules/account-usage.ts"

const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  window.addEventListener("storage", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", listener)
  }
}

const readRaw = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export const useLastRead = (harness: Session["harness"] | undefined): LastRead | null => {
  // The raw string keeps the snapshot stable between renders.
  const raw = useSyncExternalStore(subscribe, () =>
    harness === undefined ? null : readRaw(lastReadKey(harness)),
  )
  return decodeLastRead(raw)
}

export const keepLastRead = (harness: Session["harness"], lastRead: LastRead) => {
  try {
    localStorage.setItem(lastReadKey(harness), JSON.stringify(lastRead))
  } catch {
    return
  }
  for (const listener of listeners) listener()
}
