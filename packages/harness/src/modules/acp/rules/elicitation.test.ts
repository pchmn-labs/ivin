import { expect, test } from "vitest"
import { elicitationAnswer, elicitationForm } from "./elicitation.ts"

const request = (properties: object, mode = "form") => ({
  sessionId: "s",
  mode,
  message: "Questions",
  requestedSchema: { type: "object", properties },
})

test("a URL elicitation, or a form with a field ivin cannot ask, is not shown", () => {
  expect(elicitationForm(request({ q: { type: "string" } }, "url"))).toBeNull()
  expect(elicitationForm(request({ q: { type: "object", properties: {} } }))).toBeNull()
  expect(elicitationForm(request({}))).toBeNull()
})

test("a text, number or yes/no field is a question answered in the user's own words or by Yes and No", () => {
  const form = elicitationForm(
    request({
      name: { type: "string", title: "Name" },
      count: { type: "integer", title: "Count", description: "How many?" },
      sure: { type: "boolean", title: "Sure?" },
    }),
  )!

  expect(form.questions).toMatchObject([
    { question: "Name", header: "Question 1", options: [] },
    { question: "How many?", header: "Count", options: [] },
    { question: "Sure?", options: [{ label: "Yes" }, { label: "No" }] },
  ])
  expect(
    elicitationAnswer(form, [
      { question: "Name", choices: ["Ada"] },
      { question: "How many?", choices: ["3"] },
      { question: "Sure?", choices: ["No"] },
    ]),
  ).toEqual({ action: "accept", content: { name: "Ada", count: 3, sure: false } })
})
