import { expect, test } from "vitest"
import { downscale, thumbnailSize } from "./thumbnail.ts"

test("a screenshot's thumbnail keeps its shape, with its short edge at twice the largest thumbnail", () => {
  expect(thumbnailSize(2880, 1800)).toEqual({ width: 230, height: 144 })
})

test("an image already small enough keeps its size", () => {
  expect(thumbnailSize(100, 60)).toEqual({ width: 100, height: 60 })
})

test("a panorama's thumbnail is capped on its long edge", () => {
  expect(thumbnailSize(10000, 400)).toEqual({ width: 576, height: 23 })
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

  const { data } = downscale(source, 1, 1)

  expect([...data]).toEqual([170, 0, 85, 191])
})
