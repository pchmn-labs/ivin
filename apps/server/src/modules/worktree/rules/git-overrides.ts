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

// No inherited GIT_* variable (GIT_DIR, GIT_CONFIG_*...) may redirect git away from the folder whose trust was checked.
export const gitEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(
    Object.entries(env).filter(([name]) => !name.toUpperCase().startsWith("GIT_")),
  ),
  GIT_TERMINAL_PROMPT: "0",
})
