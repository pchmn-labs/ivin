// In the picker's order: the URL's `v` is the position, from 1.
export const VARIANTS = ["Head", "Log", "Outline", "Docked"] as const
export type Variant = (typeof VARIANTS)[number]
export const variantAt = (v: string | null): Variant => VARIANTS[Number(v) - 1] ?? VARIANTS[0]

export const CASES = {
  working: "Working, 2 of 5",
  real: "Long turn, 3–4 steps per to-do",
  live: "Long turn, played live",
  after: "All done, still working",
  late: "List late on the work",
  caught: "Late, then two checked off at once",
  start: "Just started",
  long: "20 to-dos, long text",
  cancelled: "One cancelled",
  approval: "Approval waiting",
  ended: "Turn ended, 2 left",
  subagent: "Subagent's list",
} as const
export type Case = keyof typeof CASES
