import { expect, test } from "vitest"
import { downscale, thumbnailSize } from "./thumbnail.ts"

test("a screenshot's thumbnail keeps its shape, with its short edge at twice the largest thumbnail", () => {
  expect(thumbnailSize(2880, 1800)).toMatchObject({ width: 230, height: 144 })
})

test("an image already small enough keeps its size", () => {
  expect(thumbnailSize(100, 60)).toMatchObject({ width: 100, height: 60 })
})

test("a long image's thumbnail keeps its start, at the same sharpness as any other", () => {
  expect(thumbnailSize(10000, 400)).toEqual({
    crop: { width: 1600, height: 400 },
    width: 576,
    height: 144,
  })
  expect(thumbnailSize(1440, 9000)).toEqual({
    crop: { width: 1440, height: 5760 },
    width: 144,
    height: 576,
  })
})

test("downscaling averages the pixels each one covers, ignoring transparent ones' colour", () => {
  const source = {
    width: 2,
    height: 2,
    data: new Uint8ClampedArray(
      [
        [255, 0, 0, 255],
        [0, 0, 255, 255],
        [0, 0, 0, 0],
        [255, 0, 0, 255],
      ].flat(),
    ),
  }

  const { data } = downscale(source, source, 1, 1)

  expect([...data]).toEqual([170, 0, 85, 191])
})
