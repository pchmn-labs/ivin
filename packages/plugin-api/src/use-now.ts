import { useSyncExternalStore } from "react"

type Clock = {
  now: number
  timer: ReturnType<typeof setInterval> | undefined
  readonly listeners: Set<() => void>
  readonly sync: () => void
  readonly subscribe: (listener: () => void) => () => void
}

const clocks = new Map<number, Clock>()

const makeClock = (periodMs: number): Clock => {
  const clock: Clock = {
    now: Date.now(),
    timer: undefined,
    listeners: new Set(),
    sync: () => {
      const shouldRun = clock.listeners.size > 0 && document.visibilityState !== "hidden"
      if (shouldRun && clock.timer === undefined) {
        refresh()
        clock.timer = setInterval(refresh, periodMs)
      } else if (!shouldRun && clock.timer !== undefined) {
        clearInterval(clock.timer)
        clock.timer = undefined
      }
    },
    subscribe: (listener) => {
      if (clock.listeners.size === 0) document.addEventListener("visibilitychange", clock.sync)
      clock.listeners.add(listener)
      clock.sync()
      return () => {
        clock.listeners.delete(listener)
        if (clock.listeners.size === 0) document.removeEventListener("visibilitychange", clock.sync)
        clock.sync()
      }
    },
  }
  const refresh = () => {
    clock.now = Date.now()
    for (const listener of clock.listeners) listener()
  }
  return (clocks.set(periodMs, clock), clock)
}

// Every caller with the same period shares one timer, which stops while the window is hidden.
export function useNow(periodMs: number): number {
  const clock = clocks.get(periodMs) ?? makeClock(periodMs)
  return useSyncExternalStore(clock.subscribe, () => {
    // A stopped clock's time is old; refreshed at most once a period, as React reads it twice per render.
    if (clock.timer === undefined && Date.now() - clock.now >= periodMs) clock.now = Date.now()
    return clock.now
  })
}
