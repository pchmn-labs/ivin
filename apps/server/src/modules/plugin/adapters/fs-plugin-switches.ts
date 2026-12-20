import { Effect, Layer } from "effect"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { PluginSwitches } from "../usecases/plugin-switches.ts"

const readJson = async (file: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(file, "utf8"))
  } catch {
    return null
  }
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []

// The desktop app writes this file too when the window freezes: a JSON array of ids.
const readIds = async (file: string) => strings(await readJson(file))

const readPicks = async (file: string) => {
  const parsed = await readJson(file)
  const picks = new Map<string, string[]>()
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return picks
  for (const [id, projects] of Object.entries(parsed)) picks.set(id, strings(projects))
  return picks
}

const writeAtomically = async (ivinHome: string, file: string, value: unknown) => {
  await mkdir(ivinHome, { recursive: true, mode: 0o700 })
  const partial = `${file}.${process.pid}.partial`
  await writeFile(partial, JSON.stringify(value))
  await rename(partial, file)
}

export const layerFsPluginSwitches = (ivinHome: string, safe: boolean) => {
  const file = join(ivinHome, "disabled-plugins.json")
  const picksFile = join(ivinHome, "plugin-projects.json")
  return Layer.succeed(PluginSwitches)({
    safe,
    disabled: Effect.promise(async () => new Set(safe ? [] : await readIds(file))),
    setEnabled: (id, enabled) =>
      Effect.promise(async () => {
        const ids = new Set(await readIds(file))
        if (enabled) ids.delete(id)
        else ids.add(id)
        await writeAtomically(ivinHome, file, [...ids].sort())
      }),
    picks: Effect.promise(async () => (safe ? new Map() : await readPicks(picksFile))),
    setPick: (id, projects) =>
      Effect.promise(async () => {
        // Safe mode reads no pick, so writing one would replace the stored picks with a guess.
        if (safe) return
        const picks = await readPicks(picksFile)
        if (projects === null) picks.delete(id)
        else picks.set(id, [...new Set(projects)].sort())
        await writeAtomically(
          ivinHome,
          picksFile,
          Object.fromEntries([...picks].sort(([a], [b]) => a.localeCompare(b))),
        )
      }),
  })
}
