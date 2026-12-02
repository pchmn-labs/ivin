export type CloseScope = "all" | "others" | "left" | "right"

export const closeScopeOf = <T>(items: ReadonlyArray<T>, scope: CloseScope, index: number): T[] => {
  switch (scope) {
    case "all":
      return [...items]
    case "others":
      return items.filter((_, i) => i !== index)
    case "left":
      return items.slice(0, index)
    case "right":
      return items.slice(index + 1)
  }
}
