import { Context, type DateTime, type Effect } from "effect"

export class OnboardingStore extends Context.Service<
  OnboardingStore,
  {
    readonly finished: Effect.Effect<boolean>
    // Keeps the first time it was finished.
    readonly finish: (at: DateTime.Utc) => Effect.Effect<void>
  }
>()("ivin/server/OnboardingStore") {}
