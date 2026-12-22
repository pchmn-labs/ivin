import type { CommandFailed, CommandNotFound } from "@ivin/contracts/plugin"

export const miniAppCommandFailure = (
  title: string,
  error: CommandFailed | CommandNotFound,
): string =>
  `${title} failed: ${error._tag === "CommandFailed" ? error.reason : "it is no longer running"}`
