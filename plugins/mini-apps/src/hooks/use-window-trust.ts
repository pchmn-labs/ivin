import { useSyncExternalStore } from "react"

export interface AskedTrust {
  readonly appId: string
  readonly project: string
  readonly folder: string | undefined
}

let asked: AskedTrust | null = null
const listeners = new Set<() => void>()
const set = (next: AskedTrust | null) => {
  asked = next
  for (const listener of listeners) listener()
}

// The mini-app whose window opened waiting for trust, asked in ivin's window.
export const askWindowTrust = (next: AskedTrust) => set(next)
export const clearWindowTrust = () => set(null)

export const useAskedWindowTrust = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => asked,
  )
