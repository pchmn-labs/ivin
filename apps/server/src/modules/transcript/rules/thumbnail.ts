export interface Pixels {
  readonly data: Uint8ClampedArray
  readonly width: number
  readonly height: number
}

// Twice the largest thumbnail the window draws (72 px, covered), for a Retina screen.
const SHORT_EDGE = 144
// A panorama is cropped to its start anyway: past this, the bytes are never seen.
const LONG_EDGE = 576

export const thumbnailSize = (width: number, height: number) => {
  const scale = Math.min(
    1,
    SHORT_EDGE / Math.min(width, height),
    LONG_EDGE / Math.max(width, height),
  )
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

// Each pixel of the result averages the source pixels it covers.
export const downscale = (source: Pixels, width: number, height: number): Pixels => {
  if (width === source.width && height === source.height) return source
  const data = new Uint8ClampedArray(width * height * 4)
  const xBounds = Array.from({ length: width + 1 }, (_, x) =>
    Math.min(source.width, Math.floor((x * source.width) / width)),
  )
  for (let y = 0; y < height; y++) {
    const top = Math.floor((y * source.height) / height)
    const bottom = Math.max(top + 1, Math.floor(((y + 1) * source.height) / height))
    for (let x = 0; x < width; x++) {
      const left = xBounds[x]!
      const right = Math.max(left + 1, xBounds[x + 1]!)
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = top; sy < bottom; sy++) {
        for (let sx = left; sx < right; sx++) {
          const at = (sy * source.width + sx) * 4
          const alpha = source.data[at + 3]!
          // Weighted by alpha, so a transparent pixel's colour does not darken its neighbours.
          r += source.data[at]! * alpha
          g += source.data[at + 1]! * alpha
          b += source.data[at + 2]! * alpha
          a += alpha
        }
      }
      const count = (bottom - top) * (right - left)
      const out = (y * width + x) * 4
      if (a > 0) {
        data[out] = r / a
        data[out + 1] = g / a
        data[out + 2] = b / a
      }
      data[out + 3] = a / count
    }
  }
  return { data, width, height }
}
