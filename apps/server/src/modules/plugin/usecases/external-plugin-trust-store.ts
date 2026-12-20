import { Context, type Effect } from "effect"
import type { TrustedVersion } from "../rules/project-plugin-trust.ts"

export interface ExternalPluginTrustStoreService {
  readonly trusted: (id: string) => Effect.Effect<TrustedVersion | null>
  readonly trust: (id: string, version: TrustedVersion) => Effect.Effect<void>
  readonly forget: (id: string) => Effect.Effect<void>
}

// Null when the server keeps no trust: no external plugin loads.
export const ExternalPluginTrustStore = Context.Reference<ExternalPluginTrustStoreService | null>(
  "ivin/server/ExternalPluginTrustStore",
  { defaultValue: () => null },
)
