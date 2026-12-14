// OpenCode resumes, loads and forks a session only in the folder it started in, worktrees included.
export const refusesOtherFolder = (error: {
  readonly code: number | null
  readonly message: string
}) => error.code === -32602 && error.message.includes("does not belong to cwd")
