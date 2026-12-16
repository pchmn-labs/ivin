import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile, rm, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, isAbsolute, join, resolve } from "node:path"
import { parse, printParseErrorCode, type ParseError } from "jsonc-parser"
import { pluginTypePaths, tscFile } from "./plugin-types.ts"

type Paths = Record<string, string[]>

// In the plugin's folder, so `${configDir}` and the default `include` still mean that folder; the dot keeps the watcher and the plugin's hash off it.
const checkedConfig = ".ivin-check.tsconfig.json"

const extendedFile = (from: string, name: string) => {
  if (name.startsWith(".") || isAbsolute(name)) {
    const file = resolve(dirname(from), name)
    return existsSync(file) || file.endsWith(".json") ? file : `${file}.json`
  }
  const require = createRequire(from)
  for (const candidate of [name, `${name}.json`, `${name}/tsconfig.json`]) {
    try {
      return require.resolve(candidate)
    } catch {}
  }
  throw new Error(`cannot find ${name}`)
}

// The `paths` the plugin's config ends up with, made absolute: the checked config's own `paths` replace them.
const inheritedPaths = async (
  folder: string,
  config: string,
  seen = new Set<string>(),
): Promise<Paths> => {
  if (seen.has(config)) return {}
  seen.add(config)
  const json = parse(await readFile(config, "utf8").catch(() => "")) as {
    extends?: string | string[]
    compilerOptions?: { paths?: Paths }
  } | null
  const paths = json?.compilerOptions?.paths
  if (paths !== undefined) {
    return Object.fromEntries(
      Object.entries(paths).map(([key, targets]) => [
        key,
        targets.map((target) =>
          resolve(dirname(config), target.replaceAll("${configDir}", folder)),
        ),
      ]),
    )
  }
  const parents = typeof json?.extends === "string" ? [json.extends] : (json?.extends ?? [])
  // The last config extended wins.
  for (const parent of parents.toReversed()) {
    try {
      const found = await inheritedPaths(folder, extendedFile(config, parent), seen)
      if (Object.keys(found).length > 0) return found
    } catch {}
  }
  return {}
}

const run = (command: string, args: string[], cwd: string) =>
  new Promise<{ code: number; stdout: string; stderr: string }>((done, fail) => {
    execFile(command, args, { cwd, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error === null) done({ code: 0, stdout, stderr })
      else if (typeof error.code === "number") done({ code: error.code, stdout, stderr })
      else fail(new Error(`the type checker could not run: ${error.message}`, { cause: error }))
    })
  })

const check = async (folder: string, toolsFolder?: string, tsgoFolder?: string) => {
  const config = join(folder, "tsconfig.json")
  const text = await readFile(config, "utf8").catch(() => null)
  if (text === null) throw new Error("The plugin has no tsconfig.json; ivin plugin new writes one.")
  const errors: ParseError[] = []
  parse(text, errors, { allowTrailingComma: true })
  const error = errors[0]
  if (error !== undefined) {
    const line = text.slice(0, error.offset).split("\n").length
    throw new Error(`tsconfig.json: ${printParseErrorCode(error.error)} at line ${line}`)
  }
  const checked = join(folder, checkedConfig)
  try {
    const paths = { ...(await inheritedPaths(folder, config)), ...pluginTypePaths(toolsFolder) }
    // The app's own types win, wherever the app sits now.
    await writeFile(
      checked,
      JSON.stringify({ extends: "./tsconfig.json", compilerOptions: { noEmit: true, paths } }),
    )
    const result = await run(tscFile(tsgoFolder), ["-p", checked, "--pretty", "false"], folder)
    const lines: string[] = []
    for (const line of result.stdout.split("\n")) {
      if (line.trim() === "") continue
      // A message's details come on the lines below it, indented.
      if (/^\s/.test(line) && lines.length > 0) lines[lines.length - 1] += ` ${line.trim()}`
      else lines.push(line)
    }
    if (result.code !== 0 && lines.length === 0) {
      throw new Error(result.stderr.trim() || `the type checker exited with code ${result.code}`)
    }
    return lines
  } finally {
    await rm(checked, { force: true })
  }
}

// Two checks of one plugin share its checked config file: the second waits for the first.
const running = new Map<string, Promise<unknown>>()

export const checkTypes = (
  folder: string,
  toolsFolder: string | undefined,
  tsgoFolder: string | undefined,
): Promise<ReadonlyArray<string>> => {
  const next = (running.get(folder) ?? Promise.resolve())
    .catch(() => {})
    .then(() => check(folder, toolsFolder, tsgoFolder))
  running.set(folder, next)
  const forget = () => {
    if (running.get(folder) === next) running.delete(folder)
  }
  next.then(forget, forget)
  return next
}
