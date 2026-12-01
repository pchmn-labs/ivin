export type CloseSide = "all" | "left" | "right"

export const closeSideOf = <T>(items: ReadonlyArray<T>, side: CloseSide, index: number): T[] =>
  side === "all" ? [...items] : side === "left" ? items.slice(0, index) : items.slice(index + 1)
