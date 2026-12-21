const READS = new Set([
  "status",
  "diff",
  "log",
  "rev-parse",
  "rev-list",
  "ls-files",
  "merge-base",
  "merge-tree",
  "patch-id",
  "for-each-ref",
  "symbolic-ref",
  "remote",
  "check-ignore",
  "worktree list",
  "grep",
])

export const commandOf = (args: ReadonlyArray<string>) => {
  // The value after `-c` is a setting, not the command.
  const at = args.findIndex((arg, index) => !arg.startsWith("-") && args[index - 1] !== "-c")
  if (at === -1) return ""
  return args[at] === "worktree" ? `worktree ${args[at + 1] ?? ""}` : (args[at] ?? "")
}

export const withOverrides = (args: ReadonlyArray<string>): ReadonlyArray<string> => {
  const name = commandOf(args)
  return [
    "-c",
    "core.fsmonitor=false",
    ...(READS.has(name) ? ["-c", "core.hooksPath=/dev/null"] : []),
    ...(name === "fetch" ? ["-c", "protocol.ext.allow=never"] : []),
    ...args,
  ]
}

// The user's identity and transport settings, which say nothing about which repository git opens.
const KEPT = /^GIT_(AUTHOR_|COMMITTER_|SSH$|SSH_COMMAND$|SSH_VARIANT$|ASKPASS$|SSL_)/

// No other inherited GIT_* variable (GIT_DIR, GIT_CONFIG_*...) may redirect git away from the folder whose trust was checked.
export const gitEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(
    Object.entries(env).filter(([name]) => {
      const upper = name.toUpperCase()
      return !upper.startsWith("GIT_") || KEPT.test(upper)
    }),
  ),
  GIT_TERMINAL_PROMPT: "0",
})
