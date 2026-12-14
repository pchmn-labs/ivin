import { expect, test } from "vitest"
import {
  inactiveImagesSummary,
  deleteImagesDescription,
  deleteImagesTitle,
  olderImagesSummary,
  storedImagesSummary,
} from "./image-space.ts"

const MB = 1024 * 1024

test("the space and the delete confirmations count images and days in plain words", () => {
  expect(storedImagesSummary({ images: 0, files: 0, bytes: 0 })).toBe("No image is stored.")
  expect(storedImagesSummary({ images: 1312, files: 0, bytes: 0 })).toBe("1,312 images")
  expect(olderImagesSummary({ images: 0, files: 0, bytes: 0 }, 1)).toBe(
    "No image is older than 1 day.",
  )
  expect(olderImagesSummary({ images: 1, files: 0, bytes: 2.5 * MB }, 30)).toBe("1 image · 2.5 MB")
  expect(deleteImagesTitle(30, { images: 1, files: 0, bytes: 0 })).toBe(
    "Delete 1 image sent more than 30 days ago?",
  )
  expect(deleteImagesTitle("all", { images: 2, files: 0, bytes: 0 })).toBe("Delete all 2 images?")
  expect(deleteImagesTitle("all", { images: 1, files: 0, bytes: 0 })).toBe(
    "Delete the stored image?",
  )
  expect(deleteImagesTitle("inactive", { images: 3, files: 0, bytes: 0 })).toBe(
    "Delete 3 images of inactive sessions?",
  )
  expect(inactiveImagesSummary({ images: 0, files: 0, bytes: 0 })).toBe(
    "No inactive session has an image.",
  )
  expect(deleteImagesDescription({ images: 1, files: 0, bytes: 0 })).toContain(
    "Its message keeps its text",
  )
  expect(deleteImagesDescription({ images: 2, files: 0, bytes: 3.7 * MB })).toMatch(
    /^This frees 3\.7 MB\./,
  )
})

test("attached files are counted with the images once there are some", () => {
  expect(storedImagesSummary({ images: 2, files: 1, bytes: 0 })).toBe("2 images and 1 file")
  expect(olderImagesSummary({ images: 0, files: 3, bytes: MB }, 30)).toBe("3 files · 1 MB")
  expect(deleteImagesTitle("all", { images: 0, files: 1, bytes: 0 })).toBe(
    "Delete the stored file?",
  )
  expect(deleteImagesDescription({ images: 0, files: 2, bytes: 0 })).toContain(
    "Their messages keep their text. This",
  )
})
