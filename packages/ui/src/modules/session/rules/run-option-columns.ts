import type { HarnessRunOptions, OfferedModel, RunOptions } from "@ivin/contracts/session"
import type { RunOption } from "@ivin/contracts/transcript"
import type {
  ColumnMenuColumn,
  ColumnMenuItem,
} from "../../../core/components/column-menu/column-menu.tsx"
import { RUN_OPTION_LABELS, nameOf, offeredValues, usableEfforts } from "./run-options.ts"

// The values a level falls back to, marked with `tag` after their name.
export interface MarkedRunOptions {
  readonly options: RunOptions
  readonly tag: string
}

export const OLDER = "Older models"
// Below this many models, the model column has no search.
const SEARCH_FROM = 10

const items = (
  offered: HarnessRunOptions | null,
  option: RunOption,
  current: string,
  marked: MarkedRunOptions | null,
  disabled: (value: string) => boolean = () => false,
): ColumnMenuItem[] =>
  offeredValues(offered, option, current).map(({ value, name, description }) => ({
    value,
    label: marked?.options[option] === value ? `${name} (${marked.tag})` : name,
    description: option === "permissionMode" ? description : null,
    checked: value === current,
    disabled: disabled(value),
    testId: `run-option-${option}-${value}`,
  }))

const matches = (query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return (model: OfferedModel | undefined, label: string) =>
    words.every((word) =>
      `${label} ${model?.value ?? ""} ${model?.group ?? ""}`.toLowerCase().includes(word),
    )
}

const modelSections = (
  offered: HarnessRunOptions | null,
  current: RunOptions,
  query: string,
  marked: MarkedRunOptions | null,
) => {
  const offeredModels = new Map(offered?.model.values.map((model) => [model.value, model]))
  const keep = matches(query)
  const models = items(offered, "model", current.model, marked).filter((item) =>
    keep(offeredModels.get(item.value), item.label),
  )
  const sectionOf = (item: ColumnMenuItem) => {
    const model = offeredModels.get(item.value)
    return model?.older ? OLDER : model?.group
  }
  const labels = [...new Set(models.map(sectionOf))]
  // The unlabelled latest models first and the older ones last; sort() would move undefined last.
  const ordered = [
    ...labels.filter((label) => label === undefined),
    ...labels.filter((label) => label !== undefined && label !== OLDER),
    ...labels.filter((label) => label === OLDER),
  ]
  return ordered.map((label) => ({
    ...(label !== undefined && { label }),
    items: models.filter((item) => sectionOf(item) === label),
  }))
}

export type RunOptionsLoading = "offered" | "switching" | false

export const columnsFor = (
  offered: HarnessRunOptions | null,
  current: RunOptions,
  query: string,
  onQueryChange: (query: string) => void,
  marked: MarkedRunOptions | null = null,
  loading: RunOptionsLoading = false,
): ColumnMenuColumn[] => {
  if (loading === "switching") {
    return [
      {
        key: "model",
        label: RUN_OPTION_LABELS.model,
        sections: [],
        loading: "Loading models…",
      },
      { key: "effort", label: RUN_OPTION_LABELS.effort, sections: [] },
      { key: "permissionMode", label: RUN_OPTION_LABELS.permissionMode, sections: [] },
    ]
  }
  const efforts = usableEfforts(offered, current.model)
  return [
    {
      key: "model",
      label: RUN_OPTION_LABELS.model,
      sections: modelSections(offered, current, query, marked),
      ...((offered?.model.values.length ?? 0) >= SEARCH_FROM && {
        search: { label: "Search models", value: query, onChange: onQueryChange },
      }),
      ...(loading === "offered" && { loading: "Loading models…" }),
    },
    {
      key: "effort",
      label: RUN_OPTION_LABELS.effort,
      sections: [
        {
          items: items(
            offered,
            "effort",
            current.effort,
            marked,
            (value) => offered !== null && !efforts.includes(value),
          ),
        },
      ],
      ...(offered !== null &&
        efforts.length === 0 && {
          note: `${nameOf(offered, "model", current.model)} has no effort setting.`,
        }),
    },
    {
      key: "permissionMode",
      label: RUN_OPTION_LABELS.permissionMode,
      sections: [{ items: items(offered, "permissionMode", current.permissionMode, marked) }],
    },
  ]
}
