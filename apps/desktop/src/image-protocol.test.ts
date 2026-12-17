import { join } from "node:path"
import { expect, test } from "vitest"
import { imageRequest } from "./image-protocol.ts"

const folder = "/data/images"

test("an image URL names its session's folder and its file", () => {
  expect(imageRequest(folder, "ivin-image://3f2a-91/c0de-42.png")).toEqual({
    sessionId: "3f2a-91",
    imageId: "c0de-42",
    file: join(folder, "3f2a-91", "c0de-42.png"),
    thumbnail: null,
  })
})

test("a thumbnail URL names the thumbnail file beside the image", () => {
  expect(imageRequest(folder, "ivin-image://s1/i1.png?thumbnail")).toMatchObject({
    file: join(folder, "s1", "i1.png"),
    thumbnail: join(folder, "s1", "i1.thumbnail.webp"),
  })
})

test("a URL that could leave the folder, or names no image file, gives nothing", () => {
  expect(imageRequest(folder, "ivin-image://s1/..%2F..%2Fivin.db")).toBeNull()
  expect(imageRequest(folder, "ivin-image://s1/../ivin.db")).toBeNull()
  expect(imageRequest(folder, "ivin-image://s1/notes.txt")).toBeNull()
  expect(imageRequest(folder, "ivin-image://s1/a/b.png")).toBeNull()
  expect(imageRequest(folder, "not a url")).toBeNull()
})
