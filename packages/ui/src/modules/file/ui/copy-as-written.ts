import type { ClipboardEvent } from "react"

// A copied selection gives each chip's `data-copy` text, the path as the agent wrote it, in place of its label.
export const copyAsWritten = (event: ClipboardEvent) => {
  const selection = window.getSelection()
  if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return
  const fragment = selection.getRangeAt(0).cloneContents()
  const chips = fragment.querySelectorAll("[data-copy]")
  if (chips.length === 0) return
  for (const chip of chips) chip.replaceWith(chip.getAttribute("data-copy") ?? "")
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
