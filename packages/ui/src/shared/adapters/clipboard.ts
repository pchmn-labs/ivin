export function copyText(text: string): Promise<void> {
  return navigator.clipboard.writeText(text)
}

export function copyTextAndHtml(text: string, html: string): Promise<void> {
  return navigator.clipboard.write([
    new ClipboardItem({
      "text/plain": new Blob([text], { type: "text/plain" }),
      "text/html": new Blob([html], { type: "text/html" }),
    }),
  ])
}

// Drawn on a canvas, since the clipboard takes only PNG images and the CSP blocks fetching data: URLs.
const pngOf = async (src: string): Promise<Blob> => {
  const image = new Image()
  image.crossOrigin = "anonymous"
  image.src = src
  await image.decode()
  const canvas = document.createElement("canvas")
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  canvas.getContext("2d")?.drawImage(image, 0, 0)
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The image could not be drawn."))),
      "image/png",
    ),
  )
}

export function copyImage(src: string): Promise<void> {
  return navigator.clipboard.write([new ClipboardItem({ "image/png": pngOf(src) })])
}
