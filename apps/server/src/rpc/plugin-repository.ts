import { execFileSync } from "node:child_process"
import { packageJson, tempDir, writeFiles } from "./plugin-test-server.ts"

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

export const hello = (text: string, permissions: Record<string, string[]> = {}) => ({
  "package.json": packageJson({ id: "hello", name: "Hello", ui: "src/ui.tsx", permissions }),
  "src/ui.tsx": `export const activate = () => ${JSON.stringify(text)}\n`,
})

export const commitFiles = (repo: string, files: Record<string, string>) => {
  writeFiles(repo, files)
  git(repo, "add", "-A")
  git(repo, "commit", "--quiet", "-m", "change")
  return git(repo, "rev-parse", "HEAD")
}

// A repository with one commit on `main`.
export const repository = (files: Record<string, string>) => {
  const repo = tempDir("repo")
  git(repo, "init", "--quiet", "-b", "main")
  commitFiles(repo, files)
  return repo
}

export const prefixed = (folder: string, files: Record<string, string>) =>
  Object.fromEntries(Object.entries(files).map(([path, text]) => [`${folder}/${path}`, text]))
