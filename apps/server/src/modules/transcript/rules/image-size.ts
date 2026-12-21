// What a decode allocates is 4 bytes a pixel, so this caps one at about 256 MB.
export const MAX_PIXELS = 64_000_000

const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
])

const pngPixels = (bytes: Uint8Array) => {
  if (bytes.byteLength < 24) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return view.getUint32(16) * view.getUint32(20)
}

const jpegPixels = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 2
  while (at + 9 < bytes.byteLength) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1] as number
    if (marker === 0xff) at += 1
    else if (SOF_MARKERS.has(marker)) return view.getUint16(at + 5) * view.getUint16(at + 7)
    else at += 2 + view.getUint16(at + 2)
  }
  return null
}

// The pixels a PNG or a JPEG declares in its header, null when the header cannot be read.
export const declaredPixels = (bytes: Uint8Array, mediaType: string) =>
  mediaType === "image/png"
    ? pngPixels(bytes)
    : mediaType === "image/jpeg"
      ? jpegPixels(bytes)
      : null

export const exceedsPixelLimit = (bytes: Uint8Array, mediaType: string) =>
  (declaredPixels(bytes, mediaType) ?? 0) > MAX_PIXELS
