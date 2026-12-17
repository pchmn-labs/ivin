import { join } from "node:path"

export const IMAGE_SCHEME = "ivin-image"

const ID = /^[a-z0-9-]+$/i
const FILE = /^([a-z0-9-]+)\.(png|jpg|gif|webp)$/i

export interface ImageRequest {
  readonly sessionId: string
  readonly imageId: string
  readonly file: string
  // The server's `thumbnailFileName`; null when the window asks for the image itself.
  readonly thumbnail: string | null
}

// `ivin-image://<sessionId>/<imageId>.<ext>[?thumbnail]` → its files in `folder`; null for any other URL.
export const imageRequest = (folder: string, url: string): ImageRequest | null => {
  if (!URL.canParse(url)) return null
  const { hostname, pathname, searchParams } = new URL(url)
  const name = decodeURIComponent(pathname.slice(1))
  const match = FILE.exec(name)
  if (!ID.test(hostname) || !match) return null
  const imageId = match[1]!
  return {
    sessionId: hostname,
    imageId,
    file: join(folder, hostname, name),
    thumbnail: searchParams.has("thumbnail")
      ? join(folder, hostname, `${imageId}.thumbnail.webp`)
      : null,
  }
}
