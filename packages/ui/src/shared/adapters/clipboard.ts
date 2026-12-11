export function copyText(text: string): Promise<void> {
  return navigator.clipboard.writeText(text)
}

// Apps that take rich text read `html`; the others read `text`.
export function copyTextAndHtml(text: string, html: string): Promise<void> {
  return navigator.clipboard.write([
    new ClipboardItem({
      "text/plain": new Blob([text], { type: "text/plain" }),
      "text/html": new Blob([html], { type: "text/html" }),
    }),
  ])
}
