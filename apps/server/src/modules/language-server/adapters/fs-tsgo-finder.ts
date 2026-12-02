import { accessSync, constants, existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { Context, Effect, Layer } from "effect"
import { platformSuffix, tsgoPackages } from "../rules/tsgo-packages.ts"
import { TsgoFinder, type TsgoSearch } from "../usecases/tsgo-finder.ts"

// The folder of the TypeScript 7 package ivin ships (its `package.json` and `lib/`); null when the app has none.
export const BundledTsgoFolder = Context.Reference<string | null>("ivin/server/BundledTsgoFolder", {
  defaultValue: () => null,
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

export const layerFsTsgoFinder = Layer.effect(TsgoFinder)(
  Effect.gen(function* () {
    const bundledFolder = yield* BundledTsgoFolder
    return {
      find: (file, boundary) =>
        Effect.sync((): TsgoSearch => {
          let root = boundary
          for (let dir = dirname(file); ; dir = dirname(dir)) {
            const nodeModules = join(dir, "node_modules")
            const binary = existsSync(nodeModules) ? tsgoIn(nodeModules) : null
            if (binary !== null) {
              return {
                _tag: "found",
                command: binary,
                root: dir,
                version: versionBeside(binary),
                bundled: false,
              }
            }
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
          const command = bundledFolder === null ? null : join(bundledFolder, "lib", "tsc")
          return command === null || !isExecutable(command)
            ? { _tag: "none" }
            : { _tag: "found", command, root, version: versionBeside(command), bundled: true }
        }),
    }
  }),
)
