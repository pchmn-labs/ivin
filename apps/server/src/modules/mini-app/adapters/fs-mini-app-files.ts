import { Effect, Layer, Queue, Stream } from "effect"
import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import { watch } from "node:fs"
import { lstat, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import { basename, join } from "node:path"
import { pluginFolderChanges } from "../../plugin/adapters/plugin-folder-changes.ts"
import {
  MiniAppFiles,
  type AppFolder,
  type MiniAppFilesService,
} from "../usecases/mini-app-files.ts"

const MARKER = join("node_modules", ".ivin-install")
const SETTLE_MS = 100
const TOP_EXCLUDED = new Set(["node_modules", "dist"])
const GIT_LIST_TIMEOUT_MS = 10_000

const readText = (path: string) => readFile(path, "utf8").catch(() => null)
const isFolder = (path: string) =>
  stat(path).then(
    (s) => s.isDirectory(),
    () => false,
  )

const isExcluded = (path: string) =>
  path
    .split(/[/\\]/)
    .some(
      (part, index) =>
        part === ".git" || part === ".DS_Store" || (index === 0 && TOP_EXCLUDED.has(part)),
    )

// `dist` stays watched below the top: only the hash leaves out the top-level one.
const isWatchIgnored = (path: string) =>
  isExcluded(path) || path.split(/[/\\]/).some((part) => part === "node_modules")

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

// The regular files among `names`, relative to the folder; a link could read outside it.
const regularFiles = async (folder: string, names: Iterable<string>) => {
  const kept: string[] = []
  for (const path of names) {
    if (isExcluded(path)) continue
    const info = await lstat(join(folder, path)).catch(() => null)
    if (info?.isFile()) kept.push(path)
  }
  return kept.sort()
}

// The files git lists for the folder, null outside a repository or when it lists none.
const listedByGit = async (folder: string) => {
  const stdout = await new Promise<string | null>((resolve) => {
    execFile(
      "git",
      ["-C", folder, "ls-files", "-co", "--exclude-standard", "-z"],
      { timeout: GIT_LIST_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 },
      (error, out) => resolve(error === null ? out : null),
    )
  })
  if (stdout === null) return null
  const listed = await regularFiles(folder, new Set(stdout.split("\0").filter(Boolean)))
  return listed.length === 0 ? null : listed
}

const hashOf = async (folder: string) => {
  const files = (await listedByGit(folder)) ?? (await filesOf(folder))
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

// A change to a file the hash leaves out (a git-ignored one) is not announced: the folder's hash is compared.
const changesOf = (root: string, onReady?: () => void) =>
  Stream.suspend(() => {
    const seen = new Map<string, string | null>()
    return pluginFolderChanges(root, false, undefined, isWatchIgnored, onReady).pipe(
      Stream.mapEffect((name) =>
        Effect.promise(async () => ({ name, hash: await hashOf(join(root, name)) })),
      ),
      Stream.filter(({ name, hash }) => {
        const changed = !seen.has(name) || seen.get(name) !== hash
        seen.set(name, hash)
        return changed
      }),
    )
  })

// One entry per run folder: `folder` names it, `port` is its last port, `data/` is its data folder.
const runEntry = (dataRoot: string, folder: string) =>
  join(
    dataRoot,
    `${basename(folder)}-${createHash("sha256").update(folder).digest("hex").slice(0, 16)}`,
  )

// A folder that is back, after a branch switch or a volume mounted again, finds its data again.
const GONE_FOR_MS = 7 * 24 * 3600 * 1000

const isMissing = (path: string) =>
  stat(path).then(
    () => false,
    (error: NodeJS.ErrnoException) => error.code === "ENOENT",
  )

const removeDataOfGoneFolders = async (dataRoot: string, now: number) => {
  const entries = await readdir(dataRoot, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const path = join(dataRoot, entry.name)
    const folder = (await readText(join(path, "folder")))?.trim() ?? ""
    if (folder === "") continue
    if (!(await isMissing(folder))) {
      await rm(join(path, "gone"), { force: true })
      continue
    }
    const since = Number((await readText(join(path, "gone")))?.trim())
    if (!Number.isFinite(since)) await writeFile(join(path, "gone"), String(now))
    else if (now - since >= GONE_FOR_MS) await rm(path, { recursive: true, force: true })
  }
}

export const layerFsMiniAppFiles = (ivinHome: string) => {
  const dataRoot = join(ivinHome, "app-data")
  return Layer.succeed(MiniAppFiles)({
    userRoot: join(ivinHome, "apps"),
    appsIn: (root) => Effect.promise(() => appsIn(root)),
    manifestOf: (folder) => Effect.promise(() => readText(join(folder, "app.json"))),
    isFolder: (folder) => Effect.promise(() => isFolder(folder)),
    hash: (folder) => Effect.promise(() => hashOf(folder)),
    // A project's folder is never made: it is looked for until it exists.
    changes: (root, onReady) => changesOf(root, onReady),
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
          lock: lock === null ? null : createHash("sha256").update(lock).digest("hex"),
          installed: (await readText(join(folder, MARKER)))?.trim() ?? null,
        }
      }),
    markInstalled: (folder, lock) =>
      Effect.promise(async () => {
        await mkdir(join(folder, "node_modules"), { recursive: true })
        await writeFile(join(folder, MARKER), lock)
      }),
    dataFolder: (folder) =>
      Effect.promise(async () => {
        const entry = runEntry(dataRoot, folder)
        await mkdir(join(entry, "data"), { recursive: true })
        await writeFile(join(entry, "folder"), folder)
        return join(entry, "data")
      }),
    lastPort: (folder) =>
      Effect.promise(async () => {
        const port = Number((await readText(join(runEntry(dataRoot, folder), "port")))?.trim())
        return Number.isInteger(port) && port > 0 && port < 65_536 ? port : null
      }),
    keepPort: (folder, port) =>
      Effect.promise(async () => {
        const entry = runEntry(dataRoot, folder)
        await mkdir(entry, { recursive: true })
        await writeFile(join(entry, "folder"), folder)
        await writeFile(join(entry, "port"), String(port))
      }),
    removeDataOfGoneFolders: (now) => Effect.promise(() => removeDataOfGoneFolders(dataRoot, now)),
  } satisfies MiniAppFilesService)
}
