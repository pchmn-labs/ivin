import { Schema } from "effect"

// Why a variable of an agent's environment cannot have this name; null when it can.
export const variableNameProblem = (name: string): string | null => {
  if (name === "") return "A variable needs a name."
  if (name === "PATH") return "ivin sets PATH itself, so agents find the ivin command."
  if (name.startsWith("IVIN_")) return "ivin sets the names that start with IVIN_ itself."
  if (/[\s=\0]/.test(name)) return "A name has no spaces and no equals sign."
  return null
}

// A null character cannot be in a process's environment: starting the process throws.
const isVariableValue = (value: unknown) => typeof value === "string" && !value.includes("\0")

export interface InvalidVariable {
  readonly name: string
  readonly problem: string
}

export const invalidVariable = (
  variables: Readonly<Record<string, unknown>>,
): InvalidVariable | null => {
  for (const [name, value] of Object.entries(variables)) {
    const problem =
      variableNameProblem(name) ?? (isVariableValue(value) ? null : "Its value must be a string.")
    if (problem !== null) return { name, problem }
  }
  return null
}

export const EnvironmentVariables = Schema.Record(Schema.String, Schema.String).check(
  Schema.makeFilter((variables) => invalidVariable(variables)?.problem),
)
export type EnvironmentVariables = typeof EnvironmentVariables.Type
