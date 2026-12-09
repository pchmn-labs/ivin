import { DateTime, Effect, Layer } from "effect"
import { Database } from "../../../shared/adapters/database.ts"
import { OnboardingStore } from "../usecases/onboarding-store.ts"

export const layerSqliteOnboardingStore = Layer.effect(OnboardingStore)(
  Effect.gen(function* () {
    const db = yield* Database
    return {
      finished: Effect.sync(
        () => db.prepare("SELECT 1 FROM onboarding WHERE id = 1").get() !== undefined,
      ),
      finish: (at) =>
        Effect.sync(() => {
          db.prepare(
            "INSERT INTO onboarding (id, finished_at) VALUES (1, ?) ON CONFLICT (id) DO NOTHING",
          ).run(DateTime.toEpochMillis(at))
        }),
    }
  }),
)
