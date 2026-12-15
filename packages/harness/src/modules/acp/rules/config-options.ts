import type { HarnessRunOptions, OfferedValue } from "@ivin/contracts/session"
import * as Schema from "effect/Schema"

const SelectValue = Schema.Struct({
  value: Schema.String,
  name: Schema.String,
  description: Schema.optional(Schema.NullOr(Schema.String)),
})
const SelectGroup = Schema.Struct({
  group: Schema.String,
  name: Schema.String,
  options: Schema.Array(SelectValue),
})

export const ConfigOption = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  category: Schema.optional(Schema.NullOr(Schema.String)),
  type: Schema.String,
  currentValue: Schema.Unknown,
  options: Schema.optional(Schema.Array(Schema.Union([SelectValue, SelectGroup]))),
})
export type ConfigOption = typeof ConfigOption.Type

const ConfigOptions = Schema.Struct({ configOptions: Schema.Array(ConfigOption) })
const decodeConfigOptions = Schema.decodeUnknownOption(ConfigOptions)

// The `configOptions` a session/new, session/resume or set_config_option answer carries; null when it has none.
export const configOptionsOf = (value: unknown): readonly ConfigOption[] | null => {
  const decoded = decodeConfigOptions(value)
  return decoded._tag === "Some" ? decoded.value.configOptions : null
}

export type ConfigCategory = "model" | "thought_level" | "mode"

const optionOf = (options: readonly ConfigOption[], category: ConfigCategory) =>
  options.find((option) => option.type === "select" && option.category === category) ??
  options.find((option) => option.type === "select" && option.id === category)

type SelectValue = typeof SelectValue.Type

const groupedValues = (
  options: readonly ConfigOption[],
  category: ConfigCategory,
): ReadonlyArray<SelectValue & { readonly group: string | null }> =>
  (optionOf(options, category)?.options ?? []).flatMap((entry) =>
    "group" in entry
      ? entry.options.map((value) => ({ ...value, group: entry.name as string | null }))
      : [{ ...entry, group: null }],
  )

export const offeredValues = (
  options: readonly ConfigOption[],
  category: ConfigCategory,
): OfferedValue[] =>
  groupedValues(options, category).map(({ value, name, description }) => ({
    value,
    name,
    description: description ?? null,
  }))

// How the agent writes a model's name: its group, when the name carries one, and the rest.
export type ModelName = (name: string) => { readonly group: string | null; readonly name: string }

export const plainModelName: ModelName = (name) => ({ group: null, name })

export const currentValue = (
  options: readonly ConfigOption[],
  category: ConfigCategory,
): string | null => {
  const value = optionOf(options, category)?.currentValue
  return typeof value === "string" ? value : null
}

// The set_config_option call that gives `category` this value; null when it already has it or the agent does not offer it.
export const configChange = (
  options: readonly ConfigOption[],
  category: ConfigCategory,
  value: string,
): { readonly configId: string; readonly value: string } | null => {
  const option = optionOf(options, category)
  if (option === undefined || option.currentValue === value) return null
  if (!offeredValues(options, category).some((offered) => offered.value === value)) return null
  return { configId: option.id, value }
}

export interface PermissionModes {
  // What the user picks from, given the agent's own modes.
  readonly offered: (
    modes: readonly OfferedValue[],
    current: string | null,
  ) => HarnessRunOptions["permissionMode"]
  // The agent mode a pick runs in, and what it adds to `env`, the environment the agent would get.
  readonly apply: (
    permissionMode: string,
    env: Readonly<Record<string, string | undefined>>,
  ) => {
    readonly mode: string
    readonly env: Readonly<Record<string, string>>
  }
}

export const agentModes: PermissionModes = {
  offered: (modes, current) => ({ values: [...modes], default: current ?? modes[0]?.value ?? "" }),
  apply: (permissionMode) => ({ mode: permissionMode, env: {} }),
}

export const acpRunOptions = (
  options: readonly ConfigOption[],
  permissionModes: PermissionModes,
  modelName: ModelName = plainModelName,
): HarnessRunOptions => {
  const efforts = offeredValues(options, "thought_level")
  return {
    // The agent lists the efforts of its current model only, so every model offers them.
    model: {
      values: groupedValues(options, "model").map(({ value, description, ...listed }) => {
        const { group, name } = modelName(listed.name)
        const heading = listed.group ?? group
        return {
          value,
          name,
          description: description ?? null,
          efforts: efforts.map((effort) => effort.value),
          older: false,
          ...(heading !== null && { group: heading }),
        }
      }),
      default: currentValue(options, "model") ?? "",
    },
    effort: { values: efforts, default: currentValue(options, "thought_level") ?? "" },
    permissionMode: permissionModes.offered(
      offeredValues(options, "mode"),
      currentValue(options, "mode"),
    ),
  }
}
