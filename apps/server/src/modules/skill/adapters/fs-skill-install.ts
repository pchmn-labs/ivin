import type { SkillInstall } from "@ivin/contracts/server"
import { Harnesses } from "@ivin/harness"
import { Effect } from "effect"
import { createHash } from "node:crypto"
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { basename, dirname, join, relative } from "node:path"
import { logError } from "../../log/usecases/log-error.ts"
import { skillInstallStatus } from "../rules/skill-install-status.ts"

export const SKILL_MARKER = ".installed-by-ivin"

interface SkillFile {
  readonly path: string
  readonly content: Uint8Array
}

const filesOf = (folder: string): SkillFile[] =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name)
      return { path: relative(folder, path), content: readFileSync(path) }
    })

const versionOf = (files: readonly SkillFile[]) => {
  const hash = createHash("sha256")
  for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    hash.update(`${file.path}\0${file.content.length}\0`).update(file.content)
  }
  return hash.digest("hex").slice(0, 16)
}

const markerOf = (folder: string) => {
  // A link of the skill's name is the user's, even one to a skill ivin wrote.
  if (lstatSync(folder, { throwIfNoEntry: false })?.isSymbolicLink()) return null
  try {
    return readFileSync(join(folder, SKILL_MARKER), "utf8").trim()
  } catch {
    return null
  }
}

const exists = (path: string) => lstatSync(path, { throwIfNoEntry: false }) !== undefined

const removeLeftovers = (skillsFolder: string, prefix: string) => {
  for (const entry of readdirSync(skillsFolder)) {
    if (join(skillsFolder, entry).startsWith(prefix)) {
      rmSync(join(skillsFolder, entry), { recursive: true, force: true })
    }
  }
}

interface SourceSkill {
  readonly name: string
  readonly read:
    | { readonly files: SkillFile[]; readonly version: string }
    | { readonly cause: unknown }
}

const readSkill = (source: string): SourceSkill => {
  const name = basename(source)
  try {
    const files = filesOf(source)
    return { name, read: { files, version: versionOf(files) } }
  } catch (cause) {
    return { name, read: { cause } }
  }
}

const installReadSkill = (
  { name, read }: SourceSkill,
  skillsFolder: string,
): SkillInstall & { readonly cause?: unknown } => {
  const path = join(skillsFolder, name)
  if ("cause" in read) return { name, path, status: "failed", cause: read.cause }
  const { files, version } = read
  const stagingPrefix = join(skillsFolder, `.${name}-`)
  let staging: string | null = null
  try {
    if (exists(skillsFolder)) removeLeftovers(skillsFolder, stagingPrefix)
    const status = skillInstallStatus(
      { exists: exists(path), markerVersion: markerOf(path) },
      version,
    )
    if (status === "upToDate" || status === "notOurs") return { name, path, status }

    mkdirSync(skillsFolder, { recursive: true })
    // Written beside the skill, then renamed, so a crash never leaves a half-written skill.
    staging = mkdtempSync(stagingPrefix)
    for (const file of files) {
      mkdirSync(dirname(join(staging, file.path)), { recursive: true })
      writeFileSync(join(staging, file.path), file.content)
    }
    writeFileSync(join(staging, SKILL_MARKER), `${version}\n`)
    if (status === "updated") {
      const previous = `${staging}-previous`
      renameSync(path, previous)
      try {
        renameSync(staging, path)
      } catch (cause) {
        renameSync(previous, path)
        throw cause
      }
      try {
        rmSync(previous, { recursive: true, force: true })
      } catch {
        // The skill is already in place; the next launch removes what is left.
      }
    } else {
      renameSync(staging, path)
    }
    return { name, path, status }
  } catch (cause) {
    if (staging !== null) rmSync(staging, { recursive: true, force: true })
    return { name, path, status: "failed", cause }
  }
}

export const installSkill = (source: string, skillsFolder: string) =>
  installReadSkill(readSkill(source), skillsFolder)

const RETIRED_SKILLS = ["ivin-customize"]

// True when it removed the folder; one without ivin's marker is the user's and stays.
export const removeRetiredSkill = (skillsFolder: string, name: string) => {
  const path = join(skillsFolder, name)
  const prefix = join(skillsFolder, `.${name}-`)
  if (exists(skillsFolder)) removeLeftovers(skillsFolder, prefix)
  if (markerOf(path) === null) return false
  // Moved aside first: a removal cut short would otherwise leave a folder without the marker, kept forever.
  const removing = mkdtempSync(prefix)
  renameSync(path, join(removing, name))
  rmSync(removing, { recursive: true, force: true })
  return true
}

// Where each harness reads the user's skills from now, which its environment variables can move.
export const skillsFolders = Effect.gen(function* () {
  const { providers } = yield* Harnesses
  const folders = yield* Effect.forEach(providers, ({ skillsFolder }) => skillsFolder)
  return new Set(folders.filter((folder) => folder !== null))
})

// Each folder of `source` is a skill.
export const installSkills = (source: string, folders: ReadonlySet<string>) =>
  Effect.gen(function* () {
    const skills = readdirSync(source, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => readSkill(join(source, entry.name)))
    const installs: SkillInstall[] = []
    for (const skillsFolder of folders) {
      for (const name of RETIRED_SKILLS) {
        try {
          if (removeRetiredSkill(skillsFolder, name))
            yield* Effect.logInfo(`removed the retired ${name} skill from ${skillsFolder}`)
        } catch (cause) {
          yield* logError("retired skill removal", cause)
        }
      }
      for (const skill of skills) {
        const { cause, ...install } = installReadSkill(skill, skillsFolder)
        if (install.status === "failed") {
          yield* logError("skill install", cause)
        } else {
          yield* Effect.logInfo(`the ${install.name} skill at ${install.path}: ${install.status}`)
        }
        installs.push(install)
      }
    }
    return installs
  })
