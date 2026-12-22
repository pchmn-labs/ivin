import { Effect, Layer } from "effect"
import { Database } from "../../../shared/adapters/database.ts"
import { MiniAppTrustStore } from "../usecases/mini-app-trust-store.ts"

export const layerSqliteMiniAppTrust = Layer.effect(MiniAppTrustStore)(
  Effect.gen(function* () {
    const db = yield* Database
    return {
      trusted: (project, app) =>
        Effect.sync(() => {
          const row = db
            .prepare("SELECT hash, permissions FROM mini_app_trust WHERE project = ? AND app = ?")
            .get(project, app) as { hash: string; permissions: string } | undefined
          return row === undefined
            ? null
            : { hash: row.hash, permissions: JSON.parse(row.permissions) as string[] }
        }),
      trust: (project, app, { hash, permissions }) =>
        Effect.sync(() => {
          db.prepare(
            `INSERT INTO mini_app_trust (project, app, hash, permissions) VALUES (?, ?, ?, ?)
             ON CONFLICT (project, app) DO UPDATE SET hash = excluded.hash, permissions = excluded.permissions`,
          ).run(project, app, hash, JSON.stringify(permissions))
        }),
    }
  }),
)
