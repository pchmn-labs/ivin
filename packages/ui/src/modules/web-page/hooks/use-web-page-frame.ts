import { useEffect, useState, type RefObject } from "react"
import type { DesktopWebPageBounds } from "../../../core/desktop-bridge.ts"
import { watchNotificationViewports } from "../../../core/components/notification/notification.tsx"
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
  // Toasts are not portalled.
  for (const toast of document.querySelectorAll(".iv-notification")) boxes.push(boxOf(toast))
  return boxes
}

// Base UI portals and the notification toasts, which are not portalled.
const OVERLAY = "[data-base-ui-portal], .iv-notification"

export interface WebPageFrame {
  // A capture of the page, drawn in its place while an overlay of the window covers it.
  readonly image: string | null
}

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
    const update = () => {
      const target = element.current
      if (target === null) return
      const box = boxOf(target)
      if (isEmptyBox(box) || !target.checkVisibility()) return send(null)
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
    const schedule = () => {
      if (frame === 0)
        frame = requestAnimationFrame(() => {
          frame = 0
          update()
        })
    }

    const overlaySizes = new ResizeObserver(schedule)
    const WATCHED = {
      attributes: true,
      attributeFilter: ["hidden", "data-open", "data-closed", "style", "class"],
    }
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes") {
          const target = record.target
          // A popup kept mounted opens or closes by an attribute; an ancestor's may move the host.
          if (
            target instanceof Element &&
            (target.closest(OVERLAY) !== null ||
              (element.current && target.contains(element.current)))
          )
            schedule()
          continue
        }
        let changed = false
        for (const node of record.addedNodes) changed = watchOverlays(node, true) || changed
        for (const node of record.removedNodes) changed = watchOverlays(node, false) || changed
        if (changed) schedule()
      }
    })
    const watchOverlays = (node: Node, observe: boolean) => {
      if (!(node instanceof Element)) return false
      const found = [...(node.matches(OVERLAY) ? [node] : []), ...node.querySelectorAll(OVERLAY)]
      for (const overlay of found) {
        if (observe) {
          overlaySizes.observe(overlay)
          mutations.observe(overlay, { childList: true, subtree: true, ...WATCHED })
        } else overlaySizes.unobserve(overlay)
      }
      return found.length > 0
    }
    watchOverlays(document.body, true)
    // Toasts are not on the body: they come and go inside a viewport.
    const stopViewports = watchNotificationViewports((viewport) => {
      mutations.observe(viewport, { childList: true })
      watchOverlays(viewport, true)
      schedule()
    })
    const hostSize = new ResizeObserver(schedule)
    for (
      let ancestor = element.current?.parentElement ?? null;
      ancestor !== null && ancestor !== document.body;
      ancestor = ancestor.parentElement
    ) {
      mutations.observe(ancestor, WATCHED)
      // The side column moves the files card without resizing it, but resizes what holds it.
      hostSize.observe(ancestor)
    }
    mutations.observe(document.body, { childList: true, ...WATCHED })
    if (element.current !== null) hostSize.observe(element.current)
    window.addEventListener("resize", schedule)
    const SIGNALS = ["scroll", "transitionend", "animationend"] as const
    const onSignal = (event: Event) => {
      const host = element.current
      if (
        event.type === "scroll" &&
        host !== null &&
        event.target instanceof Node &&
        !event.target.contains(host)
      )
        return
      schedule()
    }
    for (const name of SIGNALS) document.addEventListener(name, onSignal, true)

    update()
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      hostSize.disconnect()
      overlaySizes.disconnect()
      mutations.disconnect()
      stopViewports()
      window.removeEventListener("resize", schedule)
      for (const name of SIGNALS) document.removeEventListener(name, onSignal, true)
      bridge.setBounds(key, null)
      setImage(null)
    }
  }, [key, element, live])
  return { image }
}
