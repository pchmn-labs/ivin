import { createHmac, timingSafeEqual } from "node:crypto"

export const FILE_SCHEME = "ivin-file"

const signature = (key: string, path: string) =>
  createHmac("sha256", key).update(path).digest("base64url")

// The server signs the path it checked; the desktop app serves only a path signed with its key.
// `version` changes the URL when the file changes, so the window does not show its cached copy.
export const signedFileUrl = (key: string, path: string, version: string) =>
  `${FILE_SCHEME}://image/${signature(key, path)}/${Buffer.from(path).toString("base64url")}?v=${encodeURIComponent(version)}`

// The path a URL signed with `key` names; null for any other URL.
export const signedFilePath = (key: string, url: string): string | null => {
  if (!URL.canParse(url)) return null
  const { protocol, hostname, pathname } = new URL(url)
  if (protocol !== `${FILE_SCHEME}:` || hostname !== "image") return null
  const [, given = "", encoded = "", ...rest] = pathname.split("/")
  if (rest.length > 0 || !/^[\w-]+$/.test(encoded)) return null
  const path = Buffer.from(encoded, "base64url").toString()
  const expected = Buffer.from(signature(key, path))
  const actual = Buffer.from(given)
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? path : null
}
