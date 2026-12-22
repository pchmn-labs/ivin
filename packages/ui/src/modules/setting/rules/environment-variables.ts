import { EnvironmentVariables, variableNameProblem } from "@ivin/contracts/environment-variable"
import * as Schema from "effect/Schema"

export type Variable = {
  readonly name: string
  readonly value: string
}

const isVariables = Schema.is(EnvironmentVariables)

export const variableList = (value: unknown): ReadonlyArray<Variable> =>
  isVariables(value) ? Object.entries(value).map(([name, value]) => ({ name, value })) : []

export const variableRecord = (variables: ReadonlyArray<Variable>): EnvironmentVariables =>
  Object.fromEntries(variables.map(({ name, value }) => [name, value]))

// Null when `name` can be saved beside the `others`.
export const nameProblem = (name: string, others: ReadonlyArray<string>): string | null =>
  name === ""
    ? "Enter a name."
    : (variableNameProblem(name) ??
      (others.includes(name) ? `${name} is already in the list.` : null))

export const countText = (count: number): string =>
  count === 0 ? "No env vars" : `${count} env var${count === 1 ? "" : "s"}`
