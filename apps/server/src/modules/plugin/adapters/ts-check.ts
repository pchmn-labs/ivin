import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, isAbsolute, join, resolve } from "node:path"
import { parse } from "jsonc-parser"
import { pluginTypePaths, tscFile } from "./plugin-types.ts"

type Paths = Record<string, string[]>

const extendedFile = (from: string, name: string) => {
  if (name.startsWith(".") || isAbsolute(name)) {
    const file = resolve(dirname(from), name)
    return existsSync(file) || file.endsWith(".json") ? file : `${file}.json`
  }
  const require = createRequire(from)
  try {
    return require.resolve(name)
  } catch {
    return require.resolve(`${name}/tsconfig.json`)
  }
}

// The `paths` the plugin's config ends up with, made absolute: the temporary config's own `paths` replace them.
const inheritedPaths = async (config: string, seen = new Set<string>()): Promise<Paths> => {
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
        targets.map((target) => resolve(dirname(config), target)),
      ]),
    )
  }
  const parents = typeof json?.extends === "string" ? [json.extends] : (json?.extends ?? [])
  // The last config extended wins.
  for (const parent of parents.toReversed()) {
    try {
      const found = await inheritedPaths(extendedFile(config, parent), seen)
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

export const checkTypes = async (
  folder: string,
  toolsFolder: string | undefined,
  tsgoFolder: string | undefined,
): Promise<ReadonlyArray<string>> => {
  const config = join(folder, "tsconfig.json")
  if (!existsSync(config))
    throw new Error("The plugin has no tsconfig.json; ivin plugin new writes one.")
  const temporary = await mkdtemp(join(tmpdir(), "ivin-check-"))
  try {
    const checked = join(temporary, "tsconfig.json")
    const paths = { ...(await inheritedPaths(config)), ...pluginTypePaths(toolsFolder) }
    // The app's own types win, wherever the app sits now.
    await writeFile(
      checked,
      JSON.stringify({ extends: config, compilerOptions: { noEmit: true, paths } }),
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
    await rm(temporary, { recursive: true, force: true })
  }
}
