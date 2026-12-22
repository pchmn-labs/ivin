import { expect, test } from "vitest"
import { argsCheck, wrongFieldsText } from "./check-args.ts"

const reference = {
  type: "object",
  properties: {
    sessionId: { type: "string" },
    number: { type: "integer" },
    labels: { type: "array", items: { type: "object", properties: { name: { type: "string" } } } },
  },
  required: ["sessionId"],
  additionalProperties: false,
}

const wrong = (args: Parameters<ReturnType<typeof argsCheck>>[0], schema = reference) =>
  wrongFieldsText(argsCheck(schema)(args))

test("each wrong field is named by its path", () => {
  expect(wrong({ sessionId: "s1", number: 4 })).toBe("")
  expect(wrong({ number: "4" })).toBe("sessionId is required; number must be integer")
  expect(wrong({ sessionId: "s1", labels: [{ name: 3 }] })).toBe("labels.0.name must be string")
  expect(wrong({ sessionId: "s1", nubmer: 4 })).toBe("nubmer is not a known field")
  expect(wrong(null)).toBe("the arguments must be object")
})

test("a field whose name the schema refuses is named", () => {
  const closed = { type: "object", unevaluatedProperties: false }
  expect(wrongFieldsText(argsCheck(closed)({ extra: 1 }))).toBe("extra is not a known field")
  const named = { type: "object", propertyNames: { pattern: "^a" } }
  expect(wrongFieldsText(argsCheck(named)({ bad: 1 }))).toContain("bad is not an accepted name")
})

test("a failed choice between schemas names the fields that would match one", () => {
  const either = { type: "object", anyOf: [{ required: ["number"] }, { required: ["url"] }] }
  expect(wrongFieldsText(argsCheck(either)({}))).toBe("number is required; url is required")
})

test("a schema with an id compiles again, and one naming another dialect is read", () => {
  const schema = { $schema: "http://json-schema.org/draft-07/schema#", $id: "a", type: "string" }
  expect(argsCheck(schema)("x")).toEqual([])
  expect(argsCheck({ ...schema })("x")).toEqual([])
})

test("a schema that is none, or that ajv would check in a promise, is refused", () => {
  expect(() => argsCheck({ $async: true, type: "object" })).toThrow("$async")
  expect(() => argsCheck({ type: "strin" })).toThrow("type")
})
