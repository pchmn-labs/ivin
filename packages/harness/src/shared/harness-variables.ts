import type { Harness } from "@ivin/contracts/harness"
import { Context, Effect } from "effect"

export type Variables = Readonly<Record<string, string>>

// The environment variables the user set for a harness, read each time one of its processes starts.
export const HarnessVariables = Context.Reference<(harness: Harness) => Effect.Effect<Variables>>(
  "ivin/harness/HarnessVariables",
  { defaultValue: () => () => Effect.succeed({}) },
)

export const processEnv = (variables: Variables): NodeJS.ProcessEnv => ({
  ...process.env,
  ...variables,
})
