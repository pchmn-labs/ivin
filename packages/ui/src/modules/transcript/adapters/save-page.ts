// The desktop app asks the user where to save it.
export const savePage = (title: string, html: string) => {
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }))
  const link = document.createElement("a")
  link.href = url
  link.download = `${title.replaceAll(/[/\\:*?"<>|\p{Cc}]+/gu, " ").trim() || "Diagram"}.html`
  link.click()
  // Revoked at once, the download would find nothing to read.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
