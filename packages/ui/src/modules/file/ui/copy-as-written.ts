import { useEffect } from "react"

const UNSELECTABLE = "data-copy-skip"

const intersecting = (range: Range, selector: string) => {
  const root = range.commonAncestorContainer
  const scope = root instanceof Element ? root : root.parentElement
  if (scope === null) return []
  const found = [...scope.querySelectorAll(selector)].filter((el) => range.intersectsNode(el))
  const own = scope.closest(selector)
  return own === null ? found : [own, ...found]
}

// A copied selection gives each chip's `data-copy` text, the path as the agent wrote it, in place of its label.
const copyAsWritten = (event: ClipboardEvent) => {
  const selection = window.getSelection()
  if (event.clipboardData === null || selection === null || selection.rangeCount === 0) return
  if (selection.isCollapsed) return
  const range = selection.getRangeAt(0)
  if (intersecting(range, "[data-copy]").length === 0) return
  // A clone keeps what `user-select: none` leaves out of a native copy, such as a message's time.
  const skipped = intersecting(range, "*").filter(
    (el) => getComputedStyle(el).userSelect === "none",
  )
  for (const el of skipped) el.setAttribute(UNSELECTABLE, "")
  const fragment = range.cloneContents()
  for (const el of skipped) el.removeAttribute(UNSELECTABLE)
  for (const el of fragment.querySelectorAll(`[${UNSELECTABLE}]`)) el.remove()
  for (const chip of fragment.querySelectorAll("[data-copy]"))
    chip.replaceWith(chip.getAttribute("data-copy") ?? "")
  // `innerText` breaks lines between blocks only for an element in the page.
  const holder = document.createElement("div")
  holder.style.cssText = "position: fixed; top: 0; left: -10000px;"
  holder.append(fragment)
  document.body.append(holder)
  event.clipboardData.setData("text/plain", holder.innerText)
  event.clipboardData.setData("text/html", holder.innerHTML)
  holder.remove()
  event.preventDefault()
}

let users = 0

// On the document, since a selection that starts in the user's message fires `copy` outside any answer.
export const useCopyAsWritten = () => {
  useEffect(() => {
    if (users++ === 0) document.addEventListener("copy", copyAsWritten)
    return () => {
      if (--users === 0) document.removeEventListener("copy", copyAsWritten)
    }
  }, [])
}
