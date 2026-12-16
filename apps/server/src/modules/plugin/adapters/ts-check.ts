import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync } from "node:fs"
import { readFile, rm, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, isAbsolute, join, resolve } from "node:path"
import { parse, printParseErrorCode, type ParseError } from "jsonc-parser/lib/esm/main.js"
import { pluginTypePaths, tscFile } from "./plugin-types.ts"

type Paths = Record<string, string[]>

// The checked config sits in the plugin's folder, so `${configDir}` and the default `include` still mean that folder; the dot keeps the watcher and the plugin's hash off it.
const checkedName = ".ivin-check.tsconfig.json"

// Options that print more than diagnostics, which the check would return as errors.
const quiet = {
  listFiles: false,
  listEmittedFiles: false,
  explainFiles: false,
  diagnostics: false,
  extendedDiagnostics: false,
  traceResolution: false,
}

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

// The `paths` the plugin's config ends up with, made absolute, or undefined when none sets them: the checked config's own `paths` replace them.
const inheritedPaths = async (
  folder: string,
  config: string,
  seen = new Set<string>(),
): Promise<Paths | undefined> => {
  if (seen.has(config)) return undefined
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
      if (found !== undefined) return found
    } catch {}
  }
  return undefined
}

const run = (command: string, args: string[], cwd: string) =>
  new Promise<{ code: number; stdout: string; stderr: string }>((done, fail) => {
    execFile(command, args, { cwd, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error === null) done({ code: 0, stdout, stderr })
      else if (typeof error.code === "number") done({ code: error.code, stdout, stderr })
      else fail(new Error(`the type checker could not run: ${error.message}`, { cause: error }))
    })
  })

export const checkTypes = async (
  folder: string,
  toolsFolder: string | undefined,
  tsgoFolder: string | undefined,
): Promise<ReadonlyArray<string>> => {
  const config = join(folder, "tsconfig.json")
  const text = await readFile(config, "utf8").catch(() => null)
  if (text === null) throw new Error("The plugin has no tsconfig.json; ivin plugin new writes one.")
  const errors: ParseError[] = []
  const own = parse(text, errors, { allowTrailingComma: true }) as { references?: unknown } | null
  const error = errors[0]
  if (error !== undefined) {
    const line = text.slice(0, error.offset).split("\n").length
    throw new Error(`tsconfig.json: ${printParseErrorCode(error.error)} at line ${line}`)
  }
  const name = `.ivin-check-${randomUUID()}.tsconfig.json`
  const checked = join(folder, name)
  let created = false
  try {
    const paths = { ...(await inheritedPaths(folder, config)), ...pluginTypePaths(toolsFolder) }
    const compilerOptions = { noEmit: true, paths, ...quiet }
    // `wx` writes through no link and over no file of the author's. `references` is not inherited by `extends`.
    await writeFile(
      checked,
      JSON.stringify({ extends: "./tsconfig.json", references: own?.references, compilerOptions }),
      { flag: "wx" },
    )
    created = true
    const result = await run(tscFile(tsgoFolder), ["-p", checked, "--pretty", "false"], folder)
    const lines: string[] = []
    for (const line of result.stdout.split("\n")) {
      if (line.trim() === "") continue
      // A message's details come on the lines below it, indented.
      if (/^\s/.test(line) && lines.length > 0) lines[lines.length - 1] += ` ${line.trim()}`
      // The same name each time, so the log of a plugin's errors does not grow with each check.
      else lines.push(line.replaceAll(name, checkedName))
    }
    if (result.code !== 0 && lines.length === 0) {
      throw new Error(result.stderr.trim() || `the type checker exited with code ${result.code}`)
    }
    return lines
  } finally {
    if (created) await rm(checked, { force: true })
  }
}
