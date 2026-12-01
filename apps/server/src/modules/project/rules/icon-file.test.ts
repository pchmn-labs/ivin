import { expect, test } from "vitest"
import { iconExtension, iconMediaType } from "./icon-file.ts"

test.each([
  ["/a/logo.PNG", "image/png"],
  ["/a/photo.jpeg", "image/jpeg"],
  ["/a/photo.jpg", "image/jpeg"],
  ["/a/logo.webp", "image/webp"],
  ["/a/logo.svg", "image/svg+xml"],
])("%s is %s", (file, mediaType) => {
  expect(iconMediaType(file)).toBe(mediaType)
})

test("a file that is not a supported image has no type", () => {
  expect(iconMediaType("/a/notes.txt")).toBeUndefined()
  expect(iconMediaType("/a/logo.gif")).toBeUndefined()
  expect(iconMediaType("/a/noextension")).toBeUndefined()
})

test("a type gives back the extension its file is stored with", () => {
  expect(
    ["image/png", "image/jpeg", "image/webp", "image/svg+xml"].map((t) =>
      iconExtension(t as never),
    ),
  ).toEqual(["png", "jpg", "webp", "svg"])
})
