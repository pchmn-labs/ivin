import type { SkillInstall } from "@ivin/contracts/server"
import { Context, Effect } from "effect"

// What installing ivin's skills at startup did, one entry per skill; empty for a harness with no skills folder. Waits while the install runs.
export const SkillInstallation = Context.Reference<Effect.Effect<ReadonlyArray<SkillInstall>>>(
  "ivin/server/SkillInstallation",
  { defaultValue: () => Effect.succeed([]) },
)
