const REPLAYED = { keydown: KeyboardEvent, keyup: KeyboardEvent, wheel: WheelEvent } as const
const POINTER = ["pointerdown", "pointerup", "pointercancel"] as const

// What happens in a frame never reaches the window's listeners: plays it again on the frame's element.
export const replayFrameEvents = (frame: HTMLIFrameElement) => {
  const content = frame.contentDocument
  if (!content) return
  const replay = (event: Event, copy: Event) => {
    if (!frame.dispatchEvent(copy)) event.preventDefault()
  }
  for (const [type, Copy] of Object.entries(REPLAYED))
    content.addEventListener(type, (event) => replay(event, new Copy(type, event)), {
      passive: type === "wheel",
    })
  for (const type of POINTER)
    content.addEventListener(type, (event) => replay(event, new PointerEvent(type, event)))
  content.addEventListener("dragenter", () => {
    // The drag goes on over the window itself, which takes the dropped files.
    frame.style.pointerEvents = "none"
    // No pointer moves during a drag, so the next move is after the drop or its cancel.
    window.addEventListener("pointermove", () => frame.style.removeProperty("pointer-events"), {
      once: true,
    })
  })
}
