import type { CallFailed } from "@ivin/contracts/plugin"
import type { MethodFailure } from "@ivin/plugin-api/ui"
import { errorTag } from "../../../shared/rules/error-tag.ts"

export const methodFailure = (error: unknown, method: string): MethodFailure => {
  if (errorTag(error) !== "CallFailed")
    return { failure: `The method ${method} could not be called.`, code: "failed" }
  const { code, reason, details } = error as CallFailed
  return {
    failure: code === "not_found" ? `The method ${method} is not available.` : reason,
    code,
    ...(details !== undefined && { details }),
  }
}
