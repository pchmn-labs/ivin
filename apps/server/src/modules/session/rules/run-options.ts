import type { HarnessRunOptions, RelaunchFailure, RunOptions } from "@ivin/contracts/session"
import type { RunOption } from "@ivin/contracts/transcript"

const OPTIONS: readonly RunOption[] = ["model", "effort", "permissionMode"]

export interface RunOptionChange {
  readonly option: RunOption
  readonly from: string
  readonly to: string
  readonly fromName: string
  readonly toName: string
}

const offers = (offered: HarnessRunOptions, option: RunOption, value: string) =>
  offered[option].values.some((offer) => offer.value === value)

// A value the harness no longer offers keeps its raw form.
const nameOf = (offered: HarnessRunOptions, option: RunOption, value: string) =>
  offered[option].values.find((offer) => offer.value === value)?.name ?? value

export const newSessionRunOptions = (
  offered: HarnessRunOptions,
  last: RunOptions | null,
): RunOptions => {
  const pick = (option: RunOption) => {
    const value = last?.[option]
    return value !== undefined && offers(offered, option, value) ? value : offered[option].default
  }
  return { model: pick("model"), effort: pick("effort"), permissionMode: pick("permissionMode") }
}

export const runOptionChanges = (
  current: RunOptions,
  requested: Partial<RunOptions>,
  offered: HarnessRunOptions,
): RunOptionChange[] =>
  OPTIONS.flatMap((option) => {
    const to = requested[option]
    const from = current[option]
    if (to === undefined || to === from) return []
    const fromName = nameOf(offered, option, from)
    return [{ option, from, to, fromName, toName: nameOf(offered, option, to) }]
  })

export const unofferedChange = (
  changes: readonly RunOptionChange[],
  offered: HarnessRunOptions,
): RunOptionChange | undefined => changes.find(({ option, to }) => !offers(offered, option, to))

export const sameRunOptions = (a: RunOptions, b: RunOptions) =>
  OPTIONS.every((option) => a[option] === b[option])

export const runOptionsOf = ({ model, effort, permissionMode }: RunOptions): RunOptions => ({
  model,
  effort,
  permissionMode,
})

export interface FirstTurn {
  readonly message: string
  readonly error: string | null
}

export type FirstTurnOutcome =
  | { readonly type: "confirmed" }
  | { readonly type: "relaunchFailure"; readonly failure: RelaunchFailure }
  | { readonly type: "none" }

export const firstTurnOutcome = (
  previous: RunOptions | null,
  options: RunOptions,
  { message, error }: FirstTurn,
): FirstTurnOutcome => {
  if (error === null) return { type: "confirmed" }
  if (previous === null || sameRunOptions(previous, options)) return { type: "none" }
  return { type: "relaunchFailure", failure: { previous, message, error } }
}
