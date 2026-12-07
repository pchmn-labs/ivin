import { useEffect, useState, type RefObject } from "react"
import type { DesktopWebPageBounds } from "../../../core/desktop-bridge.ts"
import { webPagesBridge } from "../adapters/web-pages.ts"
import { isEmptyBox, isPageCovered, type Box } from "../rules/page-overlap.ts"

const boxOf = (element: Element): Box => {
  const { left, top, right, bottom } = element.getBoundingClientRect()
  return { left, top, right, bottom }
}

// Base UI portals a popup opened inside a dialog into the dialog's portal, so each portal counts on its own.
const overlayBoxes = (page: Element): Box[] => {
  const boxes: Box[] = []
  for (const portal of document.querySelectorAll("[data-base-ui-portal]")) {
    if (portal.contains(page)) continue
    for (const part of portal.querySelectorAll(":scope > *, :scope > * > *")) {
      if (part.checkVisibility({ visibilityProperty: true })) boxes.push(boxOf(part))
    }
  }
  return boxes
}

export interface WebPageFrame {
  // A capture of the page, drawn in its place while an overlay of the window covers it.
  readonly image: string | null
}

// Keeps the desktop app's page on `element`'s box each frame, and swaps it for a capture while a
// menu, popover or dialog of the window covers it, since the page draws above the whole window.
export function useWebPageFrame(
  key: string,
  element: RefObject<HTMLElement | null>,
  live: boolean,
): WebPageFrame {
  const [image, setImage] = useState<string | null>(null)
  useEffect(() => {
    const bridge = webPagesBridge()
    if (bridge === null) return
    if (!live) {
      bridge.setBounds(key, null)
      return
    }
    let frame = 0
    let disposed = false
    let mode: "live" | "capturing" | "frozen" = "live"
    let sent = ""
    const send = (bounds: DesktopWebPageBounds | null) => {
      const signature = JSON.stringify(bounds)
      if (signature === sent) return
      sent = signature
      bridge.setBounds(key, bounds)
    }
    const freeze = () => {
      mode = "capturing"
      void bridge.capture(key).then((captured) => {
        if (disposed || mode !== "capturing") return
        mode = "frozen"
        setImage(captured)
        // The capture is drawn before the page goes, so nothing flashes.
        requestAnimationFrame(() => mode === "frozen" && send(null))
      })
    }
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const target = element.current
      if (target === null) return
      const box = boxOf(target)
      if (document.hidden || isEmptyBox(box) || !target.checkVisibility()) return send(null)
      if (isPageCovered(box, overlayBoxes(target))) {
        if (mode === "live") freeze()
        return
      }
      if (mode !== "live") {
        mode = "live"
        setImage(null)
      }
      send({ x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top })
    }
    tick()
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      bridge.setBounds(key, null)
      setImage(null)
    }
  }, [key, element, live])
  return { image }
}
