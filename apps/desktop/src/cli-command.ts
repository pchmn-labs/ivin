import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`

// The CLI starts no process of its own, so the cache folder reaches no other program.
export const cliScript = (electron: string, cliEntry: string, compileCache: string) =>
  `#!/bin/sh\nNODE_COMPILE_CACHE=${quoted(compileCache)} ELECTRON_RUN_AS_NODE=1 exec ${quoted(electron)} ${quoted(cliEntry)} "$@"\n`

const readOrNull = (path: string) => {
  try {
    return readFileSync(path, "utf8")
  } catch {
    return null
  }
}

export const writeCliCommand = (
  folder: string,
  electron: string,
  cliEntry: string,
  compileCache: string,
) => {
  const path = join(folder, "ivin")
  const script = cliScript(electron, cliEntry, compileCache)
  if (readOrNull(path) === script) return path
  mkdirSync(folder, { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, script)
  chmodSync(temporary, 0o755)
  // A rename, so an agent never runs half a script.
  renameSync(temporary, path)
  return path
}
