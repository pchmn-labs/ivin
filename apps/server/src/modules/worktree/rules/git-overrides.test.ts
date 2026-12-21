import { expect, test } from "vitest"
import { gitEnv, withOverrides } from "./git-overrides.ts"

test("a read command runs with no fsmonitor and no hooks", () => {
  expect(withOverrides(["--no-optional-locks", "status", "--porcelain"])).toEqual([
    "-c",
    "core.fsmonitor=false",
    "-c",
    "core.hooksPath=/dev/null",
    "--no-optional-locks",
    "status",
    "--porcelain",
  ])
})

test("listing worktrees is a read, adding one is not", () => {
  expect(withOverrides(["worktree", "list", "--porcelain"])).toContain("core.hooksPath=/dev/null")
  expect(withOverrides(["worktree", "add", "-b", "x", "/w", "main"])).not.toContain(
    "core.hooksPath=/dev/null",
  )
})

test("a command the user asked for keeps the repository's hooks", () => {
  for (const command of ["commit", "checkout", "merge"])
    expect(withOverrides([command, "--quiet"])).toEqual([
      "-c",
      "core.fsmonitor=false",
      command,
      "--quiet",
    ])
})

test("a fetch never runs a transport command named by the ext protocol", () => {
  expect(withOverrides(["fetch", "--quiet", "origin"])).toEqual([
    "-c",
    "core.fsmonitor=false",
    "-c",
    "protocol.ext.allow=never",
    "fetch",
    "--quiet",
    "origin",
  ])
})

test("a setting given before the command is not taken for the command", () => {
  expect(withOverrides(["-c", "grep.column=false", "grep", "-e", "x"])).toContain(
    "core.hooksPath=/dev/null",
  )
})

test("git's environment drops the inherited GIT_ variables that choose a repository and never prompts", () => {
  expect(
    gitEnv({
      PATH: "/bin",
      GIT_DIR: "/x",
      git_work_tree: "/y",
      GIT_CONFIG_COUNT: "1",
      GIT_TERMINAL_PROMPT: "1",
      GIT_SSH_COMMAND: "ssh -i key",
      GIT_AUTHOR_NAME: "Ada",
    }),
  ).toEqual({
    PATH: "/bin",
    GIT_SSH_COMMAND: "ssh -i key",
    GIT_AUTHOR_NAME: "Ada",
    GIT_TERMINAL_PROMPT: "0",
  })
})
