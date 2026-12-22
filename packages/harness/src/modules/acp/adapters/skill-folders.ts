import { existsSync } from "node:fs"
import { readFile, readdir, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"
import { Effect } from "effect"
import type { SkillNames } from "../rules/agent-commands.ts"

// Relative to each folder from the working folder up to its git root, and to the user's home unless absolute.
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

// The agent lists a skill under the `name` of its SKILL.md, which may differ from its folder's.
const FRONTMATTER_NAME = /^---\r?\n(?:.*\r?\n)*?name:\s*["']?([^"'\r\n]+?)["']?\s*\r?\n/

const skillName = (folder: string) =>
  readFile(join(folder, "SKILL.md"), "utf8").then(
    (text) => FRONTMATTER_NAME.exec(text)?.[1] ?? basename(folder),
    () => null,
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
        const name = await skillName(path)
        if (name !== null) names.add(name)
        else if (depth > 1) await collectSkills(path, depth - 1, names)
      }),
  )
}

const skillsIn = async (folders: readonly string[]) => {
  const names = new Set<string>()
  await Promise.all(folders.map((folder) => collectSkills(folder, MAX_DEPTH, names)))
  return names
}

// The agents read the skills of every folder from the working folder up to the git root; the home's are the user's.
const projectFolders = (cwd: string, home: string) => {
  let folders = [cwd]
  for (let folder = cwd; !existsSync(join(folder, ".git"));) {
    const parent = dirname(folder)
    if (parent === folder) {
      folders = [cwd]
      break
    }
    folders.push(parent)
    folder = parent
  }
  return folders.filter((folder) => folder !== home)
}

export const readSkillNames = (
  folders: SkillFolders,
  cwd: string,
  home = homedir(),
): Effect.Effect<SkillNames> =>
  Effect.promise(async () => {
    const [project, user] = await Promise.all([
      skillsIn(
        projectFolders(cwd, home).flatMap((root) =>
          folders.project.map((path) => join(root, path)),
        ),
      ),
      skillsIn(folders.home.map((path) => resolve(home, path))),
    ])
    return { project, user }
  })
