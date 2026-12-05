const rowsOf = (view: HTMLElement) =>
  (view.querySelector(".iv-transcript__rows")?.children ?? []) as ArrayLike<HTMLElement>

// Rows are offset from the list, which is their offsetParent, so a binary search reads no more than a few.
export const firstRowInView = (view: HTMLElement, at = view.scrollTop): HTMLElement | undefined => {
  const rows = rowsOf(view)
  let low = 0
  let high = rows.length
  while (low < high) {
    const middle = (low + high) >> 1
    const row = rows[middle]!
    if (row.offsetTop + row.offsetHeight > at) high = middle
    else low = middle + 1
  }
  return rows[low]
}

export const rowAt = (view: HTMLElement, index: number): HTMLElement | undefined =>
  rowsOf(view)[index]

export const rowWithId = (view: HTMLElement, id: string) =>
  view.querySelector<HTMLElement>(`[data-list-row="${CSS.escape(id)}"]`)

export const offsetInView = (view: HTMLElement, row: HTMLElement) =>
  row.getBoundingClientRect().top - view.getBoundingClientRect().top

export const scrollRowTo = (view: HTMLElement, row: HTMLElement, offset = 0) => {
  view.scrollTop += offsetInView(view, row) - offset
}

export const scrollToEnd = (view: HTMLElement) => {
  view.scrollTop = view.scrollHeight - view.clientHeight
}
