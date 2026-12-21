import { expect, test } from "vitest"
import { exceedsPixelLimit } from "./image-size.ts"

const png = (width: number, height: number) => {
  const bytes = new Uint8Array(33)
  const view = new DataView(bytes.buffer)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  view.setUint32(8, 13)
  bytes.set([0x49, 0x48, 0x44, 0x52], 12)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}

const jpeg = (width: number, height: number) => {
  const bytes = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 0, 0, 0, 1, 1, 0x11, 0,
  ])
  const view = new DataView(bytes.buffer)
  view.setUint16(13, height)
  view.setUint16(15, width)
  return bytes
}

test("a PNG or a JPEG that declares more pixels than the limit is refused before it is decoded", () => {
  expect(exceedsPixelLimit(png(20_000, 20_000), "image/png")).toBe(true)
  expect(exceedsPixelLimit(png(2880, 1800), "image/png")).toBe(false)
  expect(exceedsPixelLimit(jpeg(20_000, 20_000), "image/jpeg")).toBe(true)
  expect(exceedsPixelLimit(jpeg(4000, 3000), "image/jpeg")).toBe(false)
})

test("a header that cannot be read is left to the decoder", () => {
  expect(exceedsPixelLimit(new Uint8Array(4), "image/png")).toBe(false)
  expect(
    exceedsPixelLimit(new Uint8Array([0xff, 0xd8, 0, 0, 0, 0, 0, 0, 0, 0, 0]), "image/jpeg"),
  ).toBe(false)
})
