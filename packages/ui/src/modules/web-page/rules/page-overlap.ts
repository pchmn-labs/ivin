export interface Box {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

export const isEmptyBox = (box: Box) => box.right <= box.left || box.bottom <= box.top

// True when an overlay of the window shares some area with the page, which would draw over it.
export const isPageCovered = (page: Box, overlays: ReadonlyArray<Box>) =>
  !isEmptyBox(page) &&
  overlays.some(
    (overlay) =>
      !isEmptyBox(overlay) &&
      overlay.left < page.right &&
      overlay.right > page.left &&
      overlay.top < page.bottom &&
      overlay.bottom > page.top,
  )
