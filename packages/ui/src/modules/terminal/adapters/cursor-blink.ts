// A blinking cursor repaints the terminal forever, which keeps the GPU process from freeing its caches.
export const CURSOR_BLINK_MS = 10_000

export const blinkUntilQuiet = (setBlink: (blink: boolean) => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  return {
    wake: () => {
      clearTimeout(timer)
      setBlink(true)
      timer = setTimeout(() => setBlink(false), CURSOR_BLINK_MS)
    },
    stop: () => clearTimeout(timer),
  }
}
