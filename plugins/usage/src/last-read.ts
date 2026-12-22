import { useMemo, useSyncExternalStore } from "react"
import { parseUsageReport } from "@ivin/plugin-api/ui"
import type { Session, UsageMeter, UsageReport } from "@ivin/plugin-api/ui"
import { type LastRead, decodeLastRead, fullestLimit, lastReadKey } from "./rules/account-usage.ts"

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

export interface LastReport {
  readonly report: UsageReport
  readonly limit: UsageMeter
  readonly readAt: number
}

export const useLastReport = (harness: Session["harness"] | undefined): LastReport | null => {
  // The raw string keeps the snapshot stable between renders.
  const raw = useSyncExternalStore(subscribe, () =>
    harness === undefined ? null : readRaw(lastReadKey(harness)),
  )
  return useMemo(() => {
    const lastRead = decodeLastRead(raw)
    const report = lastRead === null ? null : parseUsageReport(lastRead.text)
    const limit = report === null ? undefined : fullestLimit(report)
    return report === null || limit === undefined || lastRead === null
      ? null
      : { report, limit, readAt: lastRead.readAt }
  }, [raw])
}

export const keepLastRead = (harness: Session["harness"], lastRead: LastRead) => {
  try {
    localStorage.setItem(lastReadKey(harness), JSON.stringify(lastRead))
  } catch {
    return
  }
  for (const listener of listeners) listener()
}
