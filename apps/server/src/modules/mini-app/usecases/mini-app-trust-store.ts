import { Context, type Effect } from "effect"
import type { TrustedVersion } from "../../plugin/rules/project-plugin-trust.ts"

export interface MiniAppTrustStoreService {
  readonly trusted: (project: string, app: string) => Effect.Effect<TrustedVersion | null>
  readonly trust: (project: string, app: string, version: TrustedVersion) => Effect.Effect<void>
}

// Null when the server keeps no trust: no project mini-app runs.
export const MiniAppTrustStore = Context.Reference<MiniAppTrustStoreService | null>(
  "ivin/server/MiniAppTrustStore",
  { defaultValue: () => null },
)
