import { Effect } from "effect"
import { CommandFailed } from "./command.ts"

const reasons = {
  otherProject: "belongs to another project",
  archived: "is archived",
  itself: "is the agent's own session",
} as const

export const sessionOutOfReach = (sessionId: string, reason: keyof typeof reasons) =>
  Effect.fail(
    new CommandFailed({
      reason: "sessionOutOfReach",
      message: `Session ${sessionId} ${reasons[reason]}: an agent reaches only the other sessions of its project.`,
    }),
  )

// An empty IVIN_SESSION_ID counts as unset.
export const callerOf = (env: NodeJS.ProcessEnv) => env["IVIN_SESSION_ID"] || undefined
