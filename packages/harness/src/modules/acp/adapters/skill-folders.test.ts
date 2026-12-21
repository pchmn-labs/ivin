import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { afterEach, expect, test } from "vitest"
import { readSkillNames } from "./skill-folders.ts"

const made: string[] = []
afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true })
})
const tempFolder = () => {
  const folder = mkdtempSync(join(tmpdir(), "ivin-skills-"))
  made.push(folder)
  return folder
}

const skill = (folder: string, frontmatter = "description: x") => {
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "SKILL.md"), `---\n${frontmatter}\n---\nbody\n`)
}

test("the project's skills are read from the working folder up to its git root, nested and linked ones included", async () => {
  const outside = tempFolder()
  const root = join(outside, "repo")
  mkdirSync(join(root, ".git"), { recursive: true })
  skill(join(outside, ".agents/skills/above-root"))
  skill(join(root, ".agents/skills/at-root"))
  skill(join(root, ".agents/skills/synced/one/nested"))
  skill(join(root, "app/.agents/skills/in-app"))
  skill(join(outside, "elsewhere/linked"))
  symlinkSync(join(outside, "elsewhere/linked"), join(root, ".agents/skills/linked"))
  mkdirSync(join(root, ".agents/skills/not-a-skill"))

  const { project } = await Effect.runPromise(
    readSkillNames({ project: [".agents/skills"], home: [] }, join(root, "app")),
  )

  expect([...project].sort()).toEqual(["at-root", "in-app", "linked", "nested"])
})

test("a skill is named by its SKILL.md, and the home's skills are the user's even when home is a git root", async () => {
  const home = tempFolder()
  mkdirSync(join(home, ".git"))
  skill(join(home, ".agents/skills/folder-name"), "name: listed-name\ndescription: x")
  mkdirSync(join(home, "work"))

  const skills = await Effect.runPromise(
    readSkillNames(
      { project: [".agents/skills"], home: [".agents/skills"] },
      join(home, "work"),
      home,
    ),
  )

  expect([...skills.project]).toEqual([])
  expect([...skills.user]).toEqual(["listed-name"])
})
