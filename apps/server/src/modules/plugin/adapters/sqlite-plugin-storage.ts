import { Effect, Layer } from "effect"
import { Database } from "../../../shared/adapters/database.ts"
import { PluginCallFailed } from "../usecases/plugin-services.ts"
import { PluginStorage } from "../usecases/plugin-storage.ts"

const MAX_VALUE_BYTES = 1_000_000
const MAX_PLUGIN_BYTES = 10_000_000

export const layerSqlitePluginStorage = Layer.effect(PluginStorage)(
  Effect.gen(function* () {
    const db = yield* Database
    return {
      get: (plugin, key) =>
        Effect.sync(() => {
          const row = db
            .prepare("SELECT value FROM plugin_storage WHERE plugin = ? AND key = ?")
            .get(plugin, key) as { value: string } | undefined
          return row === undefined ? undefined : JSON.parse(row.value)
        }),
      set: (plugin, key, value) =>
        Effect.gen(function* () {
          const json = JSON.stringify(value)
          const size = Buffer.byteLength(json) + Buffer.byteLength(key)
          if (size > MAX_VALUE_BYTES)
            return yield* new PluginCallFailed({
              reason: `storage value for "${key}" is over ${MAX_VALUE_BYTES} bytes`,
            })
          const { others } = db
            .prepare(
              `SELECT COALESCE(SUM(LENGTH(CAST(key AS BLOB)) + LENGTH(CAST(value AS BLOB))), 0) AS others
               FROM plugin_storage WHERE plugin = ? AND key != ?`,
            )
            .get(plugin, key) as { others: number }
          if (others + size > MAX_PLUGIN_BYTES)
            return yield* new PluginCallFailed({
              reason: `storage of ${plugin} would pass ${MAX_PLUGIN_BYTES} bytes`,
            })
          db.prepare(
            `INSERT INTO plugin_storage (plugin, key, value) VALUES (?, ?, ?)
             ON CONFLICT (plugin, key) DO UPDATE SET value = excluded.value`,
          ).run(plugin, key, json)
        }),
    }
  }),
)
