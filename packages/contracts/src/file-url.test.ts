import { expect, test } from "vitest"
import { signedFilePath, signedFileUrl } from "./file-url.ts"

test("a signed URL gives back the path it names, whatever its version", () => {
  const url = signedFileUrl("key", "/Users/me/Downloads/shot 1.png", "12-34")

  expect(signedFilePath("key", url)).toBe("/Users/me/Downloads/shot 1.png")
})

test("a URL signed with another key, or naming another path, gives nothing", () => {
  const url = signedFileUrl("key", "/a.png", "1")
  const otherPath = Buffer.from("/etc/passwd").toString("base64url")

  expect(signedFilePath("other key", url)).toBeNull()
  expect(signedFilePath("key", url.replace(/\/[\w-]+\?/, `/${otherPath}?`))).toBeNull()
  expect(signedFilePath("key", "ivin-file://image/x/y")).toBeNull()
  expect(signedFilePath("key", "not a url")).toBeNull()
})
