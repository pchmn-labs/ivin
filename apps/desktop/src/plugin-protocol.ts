import { realpath } from "node:fs/promises"
import { join, sep } from "node:path"

export const PLUGIN_SCHEME = "ivin-plugin"

const ID = /^[a-z0-9-]+$/

const segmentsOf = (pathname: string) => {
  try {
    return pathname.slice(1).split("/").map(decodeURIComponent)
  } catch {
    return null
  }
}

export type RealpathCache = Map<string, Promise<string>>

export const createRealpathCache = (): RealpathCache => new Map()

const cachedRealpath = (cache: RealpathCache, path: string) => {
  let resolved = cache.get(path)
  if (resolved === undefined) {
    resolved = realpath(path)
    cache.set(path, resolved)
    // A missing folder may appear later.
    resolved.catch(() => cache.delete(path))
  }
  return resolved
}

export const pluginFile = async (
  pluginsFolder: string,
  url: string,
  folders?: RealpathCache,
): Promise<string | null> => {
  if (!URL.canParse(url)) return null
  const { hostname, pathname } = new URL(url)
  const segments = segmentsOf(pathname)
  if (!ID.test(hostname) || segments === null) return null
  if (segments.some((s) => s === "" || s === "." || s === ".." || /[/\\\0]/.test(s))) return null
  const folder = join(pluginsFolder, hostname)
  try {
    // Resolved, so a symlink inside the folder cannot lead out of it.
    const [realFolder, realFile] = await Promise.all([
      folders ? cachedRealpath(folders, folder) : realpath(folder),
      realpath(join(folder, ...segments)),
    ])
    return realFile.startsWith(realFolder + sep) ? realFile : null
  } catch {
    return null
  }
}
