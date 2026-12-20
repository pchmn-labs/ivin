import { Effect, Layer } from "effect"
import { Database } from "../../../shared/adapters/database.ts"
import { ExternalPluginTrustStore } from "../usecases/external-plugin-trust-store.ts"

export const layerSqliteExternalPluginTrust = Layer.effect(ExternalPluginTrustStore)(
  Effect.gen(function* () {
    const db = yield* Database
    return {
      trusted: (id) =>
        Effect.sync(() => {
          const row = db
            .prepare("SELECT hash, permissions FROM external_plugin_trust WHERE plugin = ?")
            .get(id) as { hash: string; permissions: string } | undefined
          return row === undefined
            ? null
            : { hash: row.hash, permissions: JSON.parse(row.permissions) as string[] }
        }),
      trust: (id, { hash, permissions }) =>
        Effect.sync(() => {
          db.prepare(
            `INSERT INTO external_plugin_trust (plugin, hash, permissions) VALUES (?, ?, ?)
             ON CONFLICT (plugin) DO UPDATE SET hash = excluded.hash, permissions = excluded.permissions`,
          ).run(id, hash, JSON.stringify(permissions))
        }),
      forget: (id) =>
        Effect.sync(() => {
          db.prepare("DELETE FROM external_plugin_trust WHERE plugin = ?").run(id)
        }),
    }
  }),
)
