import type { Question, QuestionAnswer } from "@ivin/contracts/transcript"
import * as Schema from "effect/Schema"

const Choice = Schema.Struct({
  const: Schema.Union([Schema.String, Schema.Number, Schema.Boolean]),
  title: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
})
const Choices = Schema.Struct({
  oneOf: Schema.optional(Schema.Array(Choice)),
  anyOf: Schema.optional(Schema.Array(Choice)),
  enum: Schema.optional(Schema.Array(Schema.String)),
  enumNames: Schema.optional(Schema.Array(Schema.String)),
})
const Property = Schema.Struct({
  type: Schema.Literals(["string", "number", "integer", "boolean", "array"]),
  title: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  items: Schema.optional(Choices),
  ...Choices.fields,
})
type Property = typeof Property.Type
const FormRequest = Schema.Struct({
  mode: Schema.optional(Schema.Literal("form")),
  toolCallId: Schema.optional(Schema.NullOr(Schema.String)),
  requestedSchema: Schema.Struct({
    properties: Schema.Record(Schema.String, Schema.Unknown),
  }),
})
const decodeRequest = Schema.decodeUnknownOption(FormRequest)
const decodeProperty = Schema.decodeUnknownOption(Property)

type Value = string | number | boolean

interface Field {
  readonly key: string
  readonly type: "choice" | "multi" | "text" | "number" | "boolean"
  readonly options: ReadonlyArray<{ readonly value: Value; readonly label: string }>
  // The text field that takes the user's own words for this field's question.
  readonly ownWords: string | null
}

export interface ElicitationForm {
  readonly toolCallId: string | null
  readonly questions: readonly Question[]
  readonly fields: readonly Field[]
}

export type ElicitationAnswer =
  | { readonly action: "accept"; readonly content: Record<string, Value | Value[]> }
  | { readonly action: "decline" }

export const DECLINED_ELICITATION = { action: "decline" } as const
export const CANCELLED_ELICITATION = { action: "cancel" } as const

// Antigravity names the free-text field of question `q1` `q1_other`, OpenCode `q1_custom`.
const OWN_WORDS_SUFFIXES = ["_other", "_custom"]

const choicesOf = (choices: typeof Choices.Type) => {
  const listed = choices.oneOf ?? choices.anyOf
  if (listed !== undefined)
    return listed.map((choice) => {
      const label = choice.title ?? String(choice.const)
      // OpenCode repeats the label as the description when the agent gave none.
      return {
        value: choice.const,
        label,
        description: choice.description === label ? "" : (choice.description ?? ""),
      }
    })
  return (choices.enum ?? []).map((value, index) => ({
    value,
    label: choices.enumNames?.[index] ?? value,
    description: "",
  }))
}

const BOOLEAN_CHOICES = [
  { value: true, label: "Yes", description: "" },
  { value: false, label: "No", description: "" },
]

const optionsOf = (property: Property) => {
  if (property.type === "boolean") return { type: "boolean" as const, options: BOOLEAN_CHOICES }
  if (property.type === "array")
    return property.items === undefined
      ? null
      : { type: "multi" as const, options: choicesOf(property.items) }
  if (property.type !== "string") return { type: "number" as const, options: [] }
  const options = choicesOf(property)
  return { type: options.length > 0 ? ("choice" as const) : ("text" as const), options }
}

// The questions a form elicitation asks; null for a request ivin cannot show, which it declines.
export const elicitationForm = (params: unknown): ElicitationForm | null => {
  const decoded = decodeRequest(params)
  if (decoded._tag === "None") return null
  const shaped: Array<{
    readonly key: string
    readonly property: Property
    readonly shape: NonNullable<ReturnType<typeof optionsOf>>
  }> = []
  for (const [key, raw] of Object.entries(decoded.value.requestedSchema.properties)) {
    const property = decodeProperty(raw)
    const shape = property._tag === "Some" ? optionsOf(property.value) : null
    if (property._tag === "None" || shape === null) return null
    if (shape.type === "multi" && shape.options.length === 0) return null
    shaped.push({ key, property: property.value, shape })
  }
  const ownWordsOf = (key: string) =>
    OWN_WORDS_SUFFIXES.map((suffix) => `${key}${suffix}`).find((candidate) =>
      shaped.some((each) => each.key === candidate && each.shape.type === "text"),
    ) ?? null
  const hasOptions = (type: Field["type"]) => type === "choice" || type === "multi"
  const companions = new Set(
    shaped.flatMap(({ key, shape }) => {
      const own = hasOptions(shape.type) ? ownWordsOf(key) : null
      return own === null ? [] : [own]
    }),
  )
  const asked = shaped.filter(({ key }) => !companions.has(key))
  if (asked.length === 0) return null
  return {
    toolCallId: decoded.value.toolCallId ?? null,
    questions: asked.map(({ property, shape }, index) => ({
      question: property.description ?? property.title ?? `Question ${index + 1}`,
      header:
        property.description !== undefined && property.title !== undefined
          ? property.title
          : `Question ${index + 1}`,
      options: shape.options.map(({ label, description }) => ({ label, description })),
      multiSelect: shape.type === "multi",
    })),
    fields: asked.map(({ key, shape }) => ({
      key,
      type: shape.type,
      options: shape.options.map(({ value, label }) => ({ value, label })),
      ownWords: hasOptions(shape.type) ? ownWordsOf(key) : null,
    })),
  }
}

const fieldContent = (
  field: Field,
  choices: readonly string[],
): Array<[string, Value | Value[]]> => {
  const picked = choices.flatMap((choice) => {
    const option = field.options.find((each) => each.label === choice)
    return option === undefined ? [] : [option.value]
  })
  const own = choices.filter((choice) => !field.options.some((each) => each.label === choice))
  const text = own.join(", ")
  const ownWords: Array<[string, Value]> =
    field.ownWords !== null && text !== "" ? [[field.ownWords, text]] : []
  switch (field.type) {
    case "choice":
    case "boolean":
      return [
        ...(picked.length > 0 ? [[field.key, picked[0]!] as [string, Value]] : []),
        ...ownWords,
      ]
    case "multi":
      return [...(picked.length > 0 ? [[field.key, picked] as [string, Value[]]] : []), ...ownWords]
    case "text":
      return text === "" ? [] : [[field.key, text]]
    case "number": {
      const number = Number(text)
      return text === "" || !Number.isFinite(number) ? [] : [[field.key, number]]
    }
  }
}

// The answer to send back; `answers` are in the order of the form's questions, null when the user declined.
export const elicitationAnswer = (
  form: ElicitationForm,
  answers: readonly QuestionAnswer[] | null,
): ElicitationAnswer =>
  answers === null
    ? DECLINED_ELICITATION
    : {
        action: "accept",
        content: Object.fromEntries(
          form.fields.flatMap((field, index) => fieldContent(field, answers[index]?.choices ?? [])),
        ),
      }
