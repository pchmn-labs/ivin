import { existsSync } from "node:fs"
import { readdir, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { Effect } from "effect"
import type { SkillNames } from "../rules/agent-commands.ts"

// Relative to each folder from the working folder up to its git root, and to the user's home.
export interface SkillFolders {
  readonly project: readonly string[]
  readonly home: readonly string[]
}

// Deep enough for OpenCode, which reads skills nested in `~/.claude/skills`, such as the synced ones.
const MAX_DEPTH = 3

const isFolder = (path: string) =>
  stat(path).then(
    (stats) => stats.isDirectory(),
    () => false,
  )

const collectSkills = async (folder: string, depth: number, names: Set<string>): Promise<void> => {
  const entries = await readdir(folder).catch(() => [])
  await Promise.all(
    entries
      .filter((entry) => !entry.startsWith("."))
      .map(async (entry) => {
        const path = join(folder, entry)
        // stat, not the entry's type, so a link into another skills folder counts.
        if (!(await isFolder(path))) return
        if (
          await stat(join(path, "SKILL.md")).then(
            () => true,
            () => false,
          )
        )
          names.add(entry)
        else if (depth > 1) await collectSkills(path, depth - 1, names)
      }),
  )
}

const skillsIn = async (folders: readonly string[]) => {
  const names = new Set<string>()
  await Promise.all(folders.map((folder) => collectSkills(folder, MAX_DEPTH, names)))
  return names
}

// The agents read the skills of every folder from the working folder up to the git root.
const projectFolders = (cwd: string) => {
  const folders = [cwd]
  for (let folder = cwd; !existsSync(join(folder, ".git"));) {
    const parent = dirname(folder)
    if (parent === folder) return [cwd]
    folders.push(parent)
    folder = parent
  }
  return folders
}

export const readSkillNames = (folders: SkillFolders, cwd: string): Effect.Effect<SkillNames> =>
  Effect.promise(async () => {
    const [project, user] = await Promise.all([
      skillsIn(
        projectFolders(cwd).flatMap((root) => folders.project.map((path) => join(root, path))),
      ),
      skillsIn(folders.home.map((path) => join(homedir(), path))),
    ])
    return { project, user }
  })
