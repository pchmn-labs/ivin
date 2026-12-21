import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { expect, test } from "vitest"
import { readSkillNames } from "./skill-folders.ts"

const skill = (folder: string) => {
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "SKILL.md"), "---\nname: x\n---\n")
}

test("the project's skills are read from the working folder up to its git root, nested and linked ones included", async () => {
  const outside = mkdtempSync(join(tmpdir(), "ivin-skills-"))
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
