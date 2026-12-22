import type { ActionFailure } from "@ivin/plugin-api/ui"
import { AccountUsageNotRead } from "@ivin/contracts/session"

export const agentCommandsFailure = (harnessName: string): ActionFailure => ({
  text: `Could not load ${harnessName}'s skills and commands. The message still sends as typed.`,
  retryable: true,
})

export const accountUsageFailure = (error: unknown, harnessName: string): ActionFailure => ({
  text:
    error instanceof AccountUsageNotRead && error.reason === "timeout"
      ? `${harnessName} did not report the usage in time.`
      : `Could not read the usage from ${harnessName}. Check that it is signed in.`,
  retryable: true,
})
