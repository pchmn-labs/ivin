import type { SlotContribution } from "@ivin/contracts/plugin"
import { Context, Effect, Layer } from "effect"

export interface SlotContributionsService {
  readonly report: (
    window: object,
    contributions: ReadonlyArray<SlotContribution>,
  ) => Effect.Effect<void>
  readonly forget: (window: object) => Effect.Effect<void>
  // What the window that reported last shows; null while no window is connected.
  readonly current: Effect.Effect<ReadonlyArray<SlotContribution> | null>
}

export class SlotContributions extends Context.Service<
  SlotContributions,
  SlotContributionsService
>()("ivin/server/SlotContributions") {}

export const layerSlotContributions = Layer.sync(SlotContributions)(() => {
  const byWindow = new Map<object, ReadonlyArray<SlotContribution>>()
  return {
    report: (window, contributions) =>
      Effect.sync(() => {
        // Re-inserted, so the last report is the map's last entry.
        byWindow.delete(window)
        byWindow.set(window, contributions)
      }),
    forget: (window) => Effect.sync(() => void byWindow.delete(window)),
    current: Effect.sync(() => [...byWindow.values()].at(-1) ?? null),
  }
})
