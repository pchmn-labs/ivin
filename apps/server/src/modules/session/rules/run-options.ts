import type { Harness, RunDefaults } from "@ivin/contracts/harness"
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
export const nameOf = (offered: HarnessRunOptions, option: RunOption, value: string) =>
  offered[option].values.find((offer) => offer.value === value)?.name ?? value

// The first default set, from the most specific; one the harness no longer offers gives way to the harness's own.
export const newSessionRunOptions = (
  offered: HarnessRunOptions,
  defaults: ReadonlyArray<RunDefaults>,
): RunOptions => {
  const pick = (option: RunOption) => {
    const value = defaults.map((set) => set[option]).find((value) => value !== null)
    return value != null && offers(offered, option, value) ? value : offered[option].default
  }
  const model = pick("model")
  return {
    model,
    effort: usableEffort(offered, model, pick("effort")),
    permissionMode: pick("permissionMode"),
  }
}

// The first requested value the harness does not offer, an effort the model does not take included.
export const unofferedRequest = (
  offered: HarnessRunOptions,
  requested: Partial<RunOptions>,
  { model }: Pick<RunOptions, "model">,
): { readonly option: RunOption; readonly value: string } | null => {
  for (const option of OPTIONS) {
    const value = requested[option]
    if (value === undefined) continue
    const efforts = offered.model.values.find((offer) => offer.value === model)?.efforts
    const taken = option !== "effort" || efforts === undefined || efforts.includes(value)
    if (!offers(offered, option, value) || !taken) return { option, value }
  }
  return null
}

// Defaults set apart can pair a model with an effort it does not take: the closest lower one it takes.
const usableEffort = (offered: HarnessRunOptions, model: string, effort: string) => {
  const usable = offered.model.values.find((offer) => offer.value === model)?.efforts
  if (usable === undefined || usable.length === 0 || usable.includes(effort)) return effort
  const levels = offered.effort.values.map((offer) => offer.value)
  const lower = levels
    .slice(0, levels.indexOf(effort))
    .reverse()
    .find((level) => usable.includes(level))
  return lower ?? levels.find((level) => usable.includes(level)) ?? effort
}

export const newSessionHarness = (
  run: readonly Harness[],
  installed: readonly Harness[],
  preferred: Harness,
): Harness | undefined =>
  installed.includes(preferred)
    ? preferred
    : (installed[0] ?? (run.includes(preferred) ? preferred : run[0]))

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
