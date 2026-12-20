import { execFileSync } from "node:child_process"
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest"

const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: "ivin",
  GIT_AUTHOR_EMAIL: "ivin@example.com",
  GIT_COMMITTER_NAME: "ivin",
  GIT_COMMITTER_EMAIL: "ivin@example.com",
  GIT_CONFIG_GLOBAL: "/dev/null",
}

export const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, env: gitEnv, encoding: "utf8" }).trim()

export const commit = (repo: string, file: string, text = file) => {
  writeFileSync(join(repo, file), text)
  git(repo, "add", file)
  git(repo, "commit", "--quiet", "-m", file)
}

interface ClonedProject {
  root: string
  origin: string
  upstream: string
  project: string
}

const pathsIn = (root: string): ClonedProject => ({
  root,
  origin: join(root, "origin.git"),
  upstream: join(root, "upstream"),
  project: join(root, "project"),
})

// Copies are removed after the file's tests, not after each one: a concurrent test must not
// delete a folder another test is still using.
const useTemplate = (build: (template: string) => void) => {
  let template = ""
  const copies: string[] = []
  beforeAll(() => {
    template = realpathSync(mkdtempSync(join(tmpdir(), "ivin-git-template-")))
    build(template)
  })
  afterAll(() => {
    for (const path of [template, ...copies]) rmSync(path, { recursive: true, force: true })
  })
  return {
    template: () => template,
    copy: () => {
      const root = realpathSync(mkdtempSync(join(tmpdir(), "ivin-git-")))
      cpSync(template, root, { recursive: true })
      copies.push(root)
      return root
    },
  }
}

// The copied remotes still name the template's folder.
const rewriteRemotes = (copy: ClonedProject, template: string) => {
  for (const repo of [copy.upstream, copy.project]) {
    const config = join(repo, ".git", "config")
    writeFileSync(config, readFileSync(config, "utf8").replaceAll(template, copy.root))
  }
}

const buildProject = (template: string, prepare: (template: ClonedProject) => void) => {
  const { origin, upstream, project } = pathsIn(template)
  git(template, "init", "--quiet", "--bare", "-b", "main", origin)
  git(template, "init", "--quiet", "-b", "main", upstream)
  commit(upstream, "first.txt")
  git(upstream, "remote", "add", "origin", origin)
  git(upstream, "push", "--quiet", "origin", "main")
  git(template, "clone", "--quiet", origin, project)
  prepare(pathsIn(template))
}

// Call at a test file's top level. `prepare` must add no linked worktree: its paths are not rewritten.
export const useClonedProject = (prepare: (template: ClonedProject) => void = () => {}) => {
  const folders = useTemplate((template) => buildProject(template, prepare))
  const current = pathsIn("")

  beforeEach(() => {
    const copy = pathsIn(folders.copy())
    rewriteRemotes(copy, folders.template())
    Object.assign(current, copy)
  })
  afterEach(() => rmSync(current.root, { recursive: true, force: true }))

  return current
}

// For a file whose tests run concurrently: each call inside a test returns a fresh copy.
export const useClonedProjectTemplate = (prepare: (template: ClonedProject) => void = () => {}) => {
  const folders = useTemplate((template) => buildProject(template, prepare))
  return (): ClonedProject => {
    const copy = pathsIn(folders.copy())
    rewriteRemotes(copy, folders.template())
    return copy
  }
}

// Same as useClonedProjectTemplate, for a folder that is not a git project of its own.
export const useFolderTemplate = (build: (template: string) => void) => {
  const folders = useTemplate(build)
  return () => folders.copy()
}
