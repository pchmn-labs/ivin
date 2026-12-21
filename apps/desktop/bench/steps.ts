import type { BenchApp } from "./bench-app.ts"

export type Step = (text: string) => void

// The version measured first changes from one run to the next, so neither always meets a warmer machine.
export const alternate = <A>(items: ReadonlyArray<A>, run: number): ReadonlyArray<A> =>
  run % 2 === 0 ? items : items.toReversed()

// One app that fails to close does not keep the others open.
export const closeAll = async (apps: ReadonlyArray<BenchApp>): Promise<void> => {
  await Promise.allSettled(apps.map((app) => app.close()))
}
