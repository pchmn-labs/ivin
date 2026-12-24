import { readdirSync } from "node:fs"
import { createRequire } from "node:module"
import { basename, dirname, join, relative } from "node:path"
import type { PackUserConfig } from "vite-plus/pack"

const pnpmFolder = dirname(createRequire(import.meta.url).resolve("pnpm"))

// Rolldown's native binding for this machine, which the server bundle cannot hold.
const platformTag =
  process.platform === "linux" ? `linux-${process.arch}-gnu` : `${process.platform}-${process.arch}`
const fromRolldown = createRequire(createRequire(import.meta.url).resolve("rolldown"))
const rolldownBinding = join(
  dirname(fromRolldown.resolve(`@rolldown/binding-${platformTag}/package.json`)),
  `rolldown-binding.${platformTag}.node`,
)

// TypeScript 7's native package for this machine.
const tsgoFolder = dirname(
  createRequire(createRequire(import.meta.url).resolve("typescript/package.json")).resolve(
    `@typescript/typescript-${process.platform}-${process.arch}/package.json`,
  ),
)

// The types a plugin sees: the plugin API's sources and every package they import, each in a folder of its own.
const apiFolder = dirname(createRequire(import.meta.url).resolve("@ivin/plugin-api/server"))
const fromApi = createRequire(join(apiFolder, "x.ts"))
const apiTypeFolders = [
  "",
  ...readdirSync(apiFolder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => relative(apiFolder, join(entry.parentPath, entry.name))),
]
const typePackages = [
  "@types/react",
  "@types/react-dom",
  "csstype",
  "@codemirror/state",
  "@codemirror/view",
  "@marijn/find-cluster-break",
  "crelt",
  "style-mod",
  "w3c-keyname",
]
// Some packages hide their package.json behind `exports`: walk up from their entry instead.
const packageFolder = (from: NodeJS.Require, name: string) => {
  try {
    return dirname(from.resolve(`${name}/package.json`))
  } catch {
    let folder = dirname(from.resolve(name))
    while (!folder.endsWith(join("node_modules", name))) folder = dirname(folder)
    return folder
  }
}
// `folder`'s files that `keep` accepts, copied under `to` with their place in `folder`; one entry per folder.
const filteredCopy = (folder: string, to: string, keep: (path: string) => boolean) => {
  const byFolder = Map.groupBy(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
      .filter(keep),
    (path) => dirname(path),
  )
  return [...byFolder].map(([inner, paths]) => ({
    from: paths.map((path) => join(folder, path)),
    to: join(to, inner),
    flatten: true,
  }))
}

const typePackageCopies = typePackages.flatMap((name) => {
  const folder = packageFolder(
    name === "@types/react-dom" ? createRequire(import.meta.url) : fromApi,
    name,
  )
  const scope = name.includes("/") ? `/${name.split("/")[0]}` : ""
  return filteredCopy(
    folder,
    `dist/plugin-tools/plugin-types/modules${scope}/${basename(folder)}`,
    (path) => basename(path) === "package.json" || /\.d\.[cm]?ts$/.test(path),
  )
})

// pnpm ships every platform's reflink binding; the desktop app runs it only on the machine it was built for.
const reflinkBinding = `reflink-${process.platform}-${process.arch}`
const pnpmCopies = filteredCopy(pnpmFolder, "dist/pnpm", (path) => {
  if (/(^|\/)(CHANGELOG|README)\.md$/.test(path)) return false
  const binding = /(?:^|\/)@reflink\/(reflink-[^/]+)\//.exec(path)?.[1]
  return binding === undefined || binding.startsWith(reflinkBinding)
})

// Not under `node_modules`, which electron-builder leaves out of the app.
const nodePtyFolder = dirname(createRequire(import.meta.url).resolve("node-pty/package.json"))
const nodePtyNative =
  process.platform === "linux" ? "build/Release" : `prebuilds/${process.platform}-${process.arch}`

// Unmangled, so a stack trace in a log still names its functions.
const minify = { mangle: false }

const server = {
  // Each process starts from a file of `src/start/`, which loads the process's real bundle.
  entry: {
    main: "src/start/server.ts",
    "server-main": "src/main.ts",
    "webp-worker": "src/modules/transcript/adapters/webp-worker.ts",
  },
  format: "esm",
  platform: "node",
  target: "node24",
  minify,
  outDir: "dist",
  clean: true,
  fixedExtension: false,
  deps: {
    alwaysBundle: [
      /^effect/,
      /^@ivin\//,
      /^@jsquash\//,
      /^jsonc-parser/,
      // entities is parse5's dependency.
      /^parse5/,
      /^entities/,
      /^rolldown/,
      /^@rolldown\/pluginutils/,
      /^@oxc-project\//,
    ],
    neverBundle: [/^@rolldown\/binding-/, /^node-pty/],
    onlyBundle: false,
  },
  // `webp-codec.ts` reads these from `dist/wasm`, `fs-user-plugins.ts` the binding from `dist/native`, `node-pty.ts` the shell library from `dist/node-pty`, the desktop app pnpm from `dist/pnpm`, the desktop app the plugin types from `dist/plugin-tools`, and the desktop app TypeScript 7's native package from `dist/tsgo`.
  copy: [
    { from: rolldownBinding, to: "dist/native", rename: "rolldown-binding.node" },
    ...pnpmCopies,
    { from: join(tsgoFolder, "package.json"), to: "dist/tsgo" },
    { from: join(tsgoFolder, "lib"), to: "dist/tsgo" },
    { from: join(nodePtyFolder, "package.json"), to: "dist/node-pty" },
    { from: join(nodePtyFolder, "lib"), to: "dist/node-pty" },
    {
      from: join(nodePtyFolder, nodePtyNative),
      to: `dist/node-pty/${dirname(nodePtyNative)}`,
    },
    // One entry per folder, so `src/components/` keeps its place beside the files that import it.
    ...apiTypeFolders.map((folder) => ({
      from: readdirSync(join(apiFolder, folder))
        .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
        .map((name) => join(apiFolder, folder, name)),
      to: join("dist/plugin-tools/plugin-types/plugin-api/src", folder),
      flatten: true,
    })),
    ...typePackageCopies,
    {
      from: [
        "node_modules/@jsquash/png/codec/pkg/squoosh_png_bg.wasm",
        "node_modules/@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm",
        "node_modules/@jsquash/webp/codec/dec/webp_dec.wasm",
        "node_modules/@jsquash/webp/codec/enc/webp_enc_simd.wasm",
      ],
      to: "dist/wasm",
      flatten: true,
    },
  ],
} satisfies PackUserConfig

// Alone in its build, so the file shares no chunk with the server and can sit outside the asar.
const pluginHost = {
  entry: { "plugin-host": "src/start/plugin-host.ts", "plugin-host-main": "src/plugin-host.ts" },
  format: "esm",
  platform: "node",
  target: "node24",
  minify,
  outDir: "dist",
  fixedExtension: false,
  deps: {
    // ajv checks the arguments of plugins' methods; the packages after it are its dependencies.
    alwaysBundle: [
      /^effect/,
      /^@ivin\//,
      /^ajv/,
      /^fast-deep-equal/,
      /^fast-uri/,
      /^json-schema-traverse/,
      /^require-from-string/,
    ],
    onlyBundle: false,
  },
} satisfies PackUserConfig

// The plugin host starts it by name, from its own folder.
const pluginWorker = {
  ...pluginHost,
  entry: {
    "plugin-worker": "src/start/plugin-worker.ts",
    "plugin-worker-main": "src/plugin-worker.ts",
  },
} satisfies PackUserConfig

export default [server, pluginHost, pluginWorker] satisfies PackUserConfig[]
