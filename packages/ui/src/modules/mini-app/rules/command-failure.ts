import type { CallFailed } from "@ivin/contracts/plugin"

export const miniAppCommandFailure = (title: string, { code, reason }: CallFailed): string =>
  `${title} failed: ${code === "not_found" ? "it is no longer running" : reason}`
