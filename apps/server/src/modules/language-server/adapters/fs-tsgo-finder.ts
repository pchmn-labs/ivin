import { accessSync, constants, existsSync, readdirSync, readFileSync } from "node:fs"
import { delimiter, dirname, join } from "node:path"
import { Context, Effect, Layer } from "effect"
import { declaresTypeScript, platformSuffix, tsgoPackages } from "../rules/tsgo-packages.ts"
import { TsgoFinder, type TsgoSearch } from "../usecases/tsgo-finder.ts"

// Read per search, so a test provides its own without touching `process.env`.
export const TsgoSearchPath = Context.Reference<string>("ivin/server/TsgoSearchPath", {
  defaultValue: () => process.env["PATH"] ?? "",
})

const isExecutable = (path: string) => {
  try {
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

const readJson = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, "utf8"))
  } catch {
    return null
  }
}

const versionBeside = (binary: string) => {
  const json = readJson(join(dirname(binary), "..", "package.json"))
  const version = (json as { version?: unknown } | null)?.version
  return typeof version === "string" ? version : null
}

const listing = (folder: string) => {
  try {
    return readdirSync(folder)
  } catch {
    return []
  }
}

// Hoisted, then pnpm's store, then a `.bin` entry.
const tsgoIn = (nodeModules: string): string | null => {
  const suffix = platformSuffix(process.platform, process.arch)
  for (const { name, binary } of tsgoPackages) {
    const hoisted = join(nodeModules, "@typescript", `${name}-${suffix}`, "lib", binary)
    if (isExecutable(hoisted)) return hoisted
  }
  const store = join(nodeModules, ".pnpm")
  for (const { name, binary } of tsgoPackages) {
    const prefix = `@typescript+${name}-${suffix}@`
    const folders = listing(store)
      .filter((entry) => entry.startsWith(prefix))
      .sort()
      .reverse()
    for (const folder of folders) {
      const inStore = join(
        store,
        folder,
        "node_modules",
        "@typescript",
        `${name}-${suffix}`,
        "lib",
        binary,
      )
      if (isExecutable(inStore)) return inStore
    }
  }
  const bin = join(nodeModules, ".bin", "tsgo")
  return isExecutable(bin) ? bin : null
}

const onPath = (searchPath: string): string | null => {
  for (const folder of searchPath.split(delimiter)) {
    if (folder === "") continue
    const candidate = join(folder, "tsgo")
    if (isExecutable(candidate)) return candidate
  }
  return null
}

export const layerFsTsgoFinder = Layer.effect(TsgoFinder)(
  Effect.gen(function* () {
    const searchPath = yield* TsgoSearchPath
    return {
      find: (file, boundary) =>
        Effect.sync((): TsgoSearch => {
          let declared = false
          let root = boundary
          for (let dir = dirname(file); ; dir = dirname(dir)) {
            const nodeModules = join(dir, "node_modules")
            const binary = existsSync(nodeModules) ? tsgoIn(nodeModules) : null
            if (binary !== null) {
              return { _tag: "found", command: binary, root: dir, version: versionBeside(binary) }
            }
            declared ||= declaresTypeScript(readJson(join(dir, "package.json")))
            // A worktree's own `.git` file ends the search before the checkout above it.
            if (existsSync(join(dir, ".git"))) {
              root = dir
              break
            }
            if (dir === boundary || dirname(dir) === dir) {
              root = dir
              break
            }
          }
          if (declared) return { _tag: "needs-typescript-7" }
          const command = onPath(searchPath)
          return command === null
            ? { _tag: "none" }
            : { _tag: "found", command, root, version: null }
        }),
    }
  }),
)
