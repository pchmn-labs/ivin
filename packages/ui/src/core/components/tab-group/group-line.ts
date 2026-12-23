export const groupFrameOf = (name: HTMLElement | undefined) =>
  name?.closest<HTMLElement>(".iv-tab-group") ?? null

// Moves the ends of a group's line, in px, while a tab is dragged; null puts them back.
export const shiftGroupLine = (
  frame: HTMLElement,
  shift: { readonly start: number; readonly end: number } | null,
) => {
  frame.toggleAttribute("data-line-moves", shift !== null)
  if (shift === null) {
    frame.style.removeProperty("--iv-group-line-start")
    frame.style.removeProperty("--iv-group-line-end")
    return
  }
  frame.style.setProperty("--iv-group-line-start", `${shift.start}px`)
  frame.style.setProperty("--iv-group-line-end", `${-shift.end}px`)
}
