import type { HarnessRunOptions } from "@ivin/contracts/session"
import { expect, test } from "vitest"
import { columnsFor } from "./run-option-columns.ts"

const model = (value: string, extra: { older?: boolean; group?: string } = {}) => ({
  value,
  name: value,
  description: null,
  efforts: [],
  older: extra.older ?? false,
  ...(extra.group !== undefined && { group: extra.group }),
})

const offered = (models: ReturnType<typeof model>[]): HarnessRunOptions => ({
  model: { values: models, default: models[0]!.value },
  effort: { values: [], default: "" },
  permissionMode: { values: [], default: "" },
})

const sectionsOf = (options: HarnessRunOptions, query = "") =>
  columnsFor(
    options,
    { model: options.model.default, effort: "", permissionMode: "" },
    query,
    () => {},
  )[0]!.sections.map((section) => [section.label, section.items.map((item) => item.value)])

test("the latest models come first, then each provider in the order listed, then the older models", () => {
  const options = offered([
    model("claude-old", { older: true }),
    model("b/one", { group: "b" }),
    model("sonnet"),
    model("a/two", { group: "a" }),
  ])
  expect(sectionsOf(options)).toEqual([
    [undefined, ["sonnet"]],
    ["b", ["b/one"]],
    ["a", ["a/two"]],
    ["Older models", ["claude-old"]],
  ])
})

test("a search keeps the models whose name, id or provider holds every word", () => {
  const options = offered([model("b/one", { group: "bee" }), model("a/two", { group: "ant" })])
  expect(sectionsOf(options, "ant TWO")).toEqual([["ant", ["a/two"]]])
})
