// A mouse notch is about 100 px in one event: without a limit it would scroll a program by pages.
const MAX_LINES_PER_EVENT = 3

// The whole lines to scroll now, and the part of a line kept for the next event.
export const wheelLines = (
  rest: number,
  deltaY: number,
  lineHeight: number,
): { readonly lines: number; readonly rest: number } => {
  const kept = Math.sign(rest) === -Math.sign(deltaY) ? 0 : rest
  const total = kept + deltaY / lineHeight
  const whole = Math.trunc(total)
  const lines = Math.max(-MAX_LINES_PER_EVENT, Math.min(MAX_LINES_PER_EVENT, whole))
  return { lines, rest: total - whole }
}
