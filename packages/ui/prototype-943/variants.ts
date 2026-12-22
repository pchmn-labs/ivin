// In the picker's order: the URL's `v` is the position, from 1.
export const VARIANTS = ["Folded", "Open"] as const
export type Variant = (typeof VARIANTS)[number]
export const variantAt = (v: string | null): Variant => VARIANTS[Number(v) - 1] ?? VARIANTS[0]

export const CASES = {
  some: "A few variables",
  empty: "None yet",
  many: "14 variables, long values",
  refused: "Refused name",
  failed: "Save failed",
} as const
export type Case = keyof typeof CASES
