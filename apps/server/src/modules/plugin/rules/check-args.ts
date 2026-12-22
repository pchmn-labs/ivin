import type { Json } from "@ivin/plugin-api/server"
import { Ajv2020, type ErrorObject } from "ajv/dist/2020.js"

export interface WrongField {
  // Such as `issue.number`; empty for the arguments as a whole.
  readonly field: string
  readonly message: string
}

let ajv: Ajv2020 | undefined

const newAjv = () =>
  new Ajv2020({ strict: false, allErrors: true, logger: false, validateFormats: false })

const fieldOf = ({ instancePath, params }: ErrorObject) => {
  const { missingProperty, additionalProperty, unevaluatedProperty, propertyName } =
    params as Record<string, unknown>
  const last = missingProperty ?? additionalProperty ?? unevaluatedProperty ?? propertyName
  const path = instancePath
    .split("/")
    .slice(1)
    .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"))
  return [...path, ...(typeof last === "string" ? [last] : [])].join(".")
}

const messageOf = ({ keyword, message, params }: ErrorObject) => {
  if (keyword === "required") return "is required"
  if (keyword === "additionalProperties" || keyword === "unevaluatedProperties")
    return "is not a known field"
  if (keyword === "propertyNames") return "is not an accepted name"
  if (keyword === "enum") return `must be one of ${JSON.stringify(params["allowedValues"])}`
  return message ?? "is not valid"
}

// Keywords whose failure only sums up the failures of the schemas they hold.
const SUMMARIES = new Set(["anyOf", "oneOf", "if"])

// The fields of the arguments that do not match the schema. Throws when `schema` is no JSON Schema.
export const argsCheck = (schema: { readonly [key: string]: Json }) => {
  ajv ??= newAjv()
  // Only one dialect is compiled, and naming another would be refused.
  const { $schema: _, ...body } = schema
  // ajv's own keyword: it would check in a promise, after the handler ran.
  if (body["$async"]) throw new Error("$async is not a JSON Schema keyword")
  const validate = ajv.compile(body)
  // A reload compiles the same `$id` again, which the kept one would refuse.
  ajv.removeSchema(body)
  return (args: Json): ReadonlyArray<WrongField> => {
    if (validate(args)) return []
    const errors = validate.errors ?? []
    const causes = errors.filter(({ keyword }) => !SUMMARIES.has(keyword))
    return (causes.length === 0 ? errors : causes).map((error) => ({
      field: fieldOf(error),
      message: messageOf(error),
    }))
  }
}

export const wrongFieldsText = (fields: ReadonlyArray<WrongField>) =>
  fields
    .map(({ field, message }) => `${field === "" ? "the arguments" : field} ${message}`)
    .join("; ")
