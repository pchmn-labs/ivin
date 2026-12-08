// A mouse press, move or release at one coordinate along the axis of the list.
export const firePointer = (
  target: EventTarget,
  type: "pointerdown" | "pointermove" | "pointerup",
  at: { readonly clientX?: number; readonly clientY?: number },
) =>
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, ...at }),
  )
