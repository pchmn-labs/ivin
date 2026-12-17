import { Effect, Layer, Queue, Stream } from "effect"
import { createHash } from "node:crypto"
import { watch } from "node:fs"
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { pluginFolderChanges } from "../../plugin/adapters/plugin-folder-changes.ts"
import {
  MiniAppFiles,
  type AppFolder,
  type MiniAppFilesService,
} from "../usecases/mini-app-files.ts"

const MARKER = join("node_modules", ".ivin-install")
const NO_LOCK = "no-lockfile"
const SETTLE_MS = 100
const TOP_EXCLUDED = new Set(["node_modules", "dist"])

const readText = (path: string) => readFile(path, "utf8").catch(() => null)
const isFolder = (path: string) =>
  stat(path).then(
    (s) => s.isDirectory(),
    () => false,
  )

const isExcluded = (path: string) =>
  path
    .split(/[/\\]/)
    .some((part, index) => part === ".git" || (index === 0 && TOP_EXCLUDED.has(part)))

const filesOf = async (folder: string) => {
  const found: string[] = []
  const walk = async (dir: string, prefix: string): Promise<boolean> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => null)
    if (entries === null) return false
    for (const entry of entries) {
      const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`
      if (isExcluded(path)) continue
      if (entry.isDirectory()) await walk(join(dir, entry.name), path)
      else if (entry.isFile()) found.push(path)
    }
    return true
  }
  return (await walk(folder, "")) ? found.sort() : null
}

const hashOf = async (folder: string) => {
  const files = await filesOf(folder)
  if (files === null) return null
  const hash = createHash("sha256")
  for (const file of files) {
    const bytes = await readFile(join(folder, file)).catch(() => null)
    if (bytes !== null) hash.update(`${file}\0`).update(bytes).update("\0")
  }
  return hash.digest("hex")
}

const appsIn = async (root: string): Promise<AppFolder[]> => {
  const names = await readdir(root).catch(() => [])
  const apps: AppFolder[] = []
  for (const dir of names.filter((name) => !name.startsWith(".")).sort()) {
    const path = join(root, dir)
    if (await isFolder(path))
      apps.push({ dir, path, manifest: await readText(join(path, "app.json")) })
  }
  return apps
}

const manifestChanges = (folder: string) =>
  Stream.callback<void>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let timer: NodeJS.Timeout | undefined
        const watcher = watch(folder, (_, name) => {
          if (name !== "app.json") return
          clearTimeout(timer)
          timer = setTimeout(() => void Queue.offerUnsafe(queue, undefined), SETTLE_MS)
        })
        watcher.on("error", () => {})
        return { watcher, stop: () => clearTimeout(timer) }
      }),
      ({ watcher, stop }) =>
        Effect.sync(() => {
          stop()
          watcher.close()
        }),
    ).pipe(Effect.catch(() => Effect.void)),
  )

export const layerFsMiniAppFiles = (ivinHome: string) =>
  Layer.succeed(MiniAppFiles)({
    userRoot: join(ivinHome, "apps"),
    appsIn: (root) => Effect.promise(() => appsIn(root)),
    manifestOf: (folder) => Effect.promise(() => readText(join(folder, "app.json"))),
    isFolder: (folder) => Effect.promise(() => isFolder(folder)),
    hash: (folder) => Effect.promise(() => hashOf(folder)),
    // A project's folder is never made: it is looked for until it exists.
    changes: (root, onReady) => pluginFolderChanges(root, false, undefined, isExcluded, onReady),
    manifestChanges,
    installState: (folder) =>
      Effect.promise(async () => {
        if (
          !(await stat(join(folder, "package.json")).then(
            (s) => s.isFile(),
            () => false,
          ))
        ) {
          return null
        }
        const lock = await readFile(join(folder, "pnpm-lock.yaml")).catch(() => null)
        return {
          lock: lock === null ? NO_LOCK : createHash("sha256").update(lock).digest("hex"),
          installed: (await readText(join(folder, MARKER)))?.trim() ?? null,
        }
      }),
    markInstalled: (folder, lock) =>
      Effect.promise(async () => {
        await mkdir(join(folder, "node_modules"), { recursive: true })
        await writeFile(join(folder, MARKER), lock)
      }),
  } satisfies MiniAppFilesService)
