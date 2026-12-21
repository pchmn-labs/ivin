import { expect, test } from "vitest"
import {
  approvalResponseLine,
  questionResponseLine,
  tooLongRequestLine,
  withdrawResponse,
} from "./control-response.ts"

test("allowing replies with the original input", () => {
  expect(JSON.parse(approvalResponseLine("r1", true, { command: "ls" }))).toEqual({
    type: "control_response",
    response: {
      subtype: "success",
      request_id: "r1",
      response: { behavior: "allow", updatedInput: { command: "ls" } },
    },
  })
})

test("denying replies with a message", () => {
  expect(JSON.parse(approvalResponseLine("r1", false, { command: "ls" }))).toEqual({
    type: "control_response",
    response: {
      subtype: "success",
      request_id: "r1",
      response: { behavior: "deny", message: "The user denied this tool use." },
    },
  })
})

const questions = {
  questions: [
    { question: "Colour?", header: "Colour", options: [], multiSelect: false },
    { question: "Fruits?", header: "Fruits", options: [], multiSelect: true },
  ],
}

test("answering questions allows the tool with each question's choices, joined by commas", () => {
  const answers = [
    { question: "Colour?", choices: ["Green, like grass"] },
    { question: "Fruits?", choices: ["Apple", "Plum"] },
  ]

  expect(JSON.parse(questionResponseLine("r1", questions, answers))).toEqual({
    type: "control_response",
    response: {
      subtype: "success",
      request_id: "r1",
      response: {
        behavior: "allow",
        updatedInput: {
          ...questions,
          answers: { "Colour?": "Green, like grass", "Fruits?": "Apple, Plum" },
        },
      },
    },
  })
})

test("declining questions denies the tool", () => {
  expect(JSON.parse(questionResponseLine("r1", questions, null)).response.response).toEqual({
    behavior: "deny",
    message: "The user declined to answer.",
  })
})

const answer = (response: object) => ({ type: "control_response", response })

test("a withdraw answer tells whether claude cancelled the message", () => {
  expect(
    withdrawResponse(
      answer({ subtype: "success", request_id: "w1", response: { cancelled: false } }),
    ),
  ).toEqual({ requestId: "w1", result: false })
})

test("a refused withdraw carries claude's error, or a default one", () => {
  expect(withdrawResponse(answer({ subtype: "error", request_id: "w1", error: "nope" }))).toEqual({
    requestId: "w1",
    result: "nope",
  })
  expect(withdrawResponse(answer({ subtype: "error", request_id: "w1" }))).toEqual({
    requestId: "w1",
    result: "Claude Code refused to withdraw the message",
  })
})

test("an answer to another control request is not a withdraw answer", () => {
  expect(
    withdrawResponse(answer({ subtype: "success", request_id: "i1", response: { models: [] } })),
  ).toBeUndefined()
})

test("a control request too long to read is denied, and another too-long line gets no answer", () => {
  const head = `{"type":"control_request","request_id":"r9","request":{"subtype":"can_use_tool","input":`
  expect(JSON.parse(tooLongRequestLine({ tooLong: 20_000_000, head }) ?? "")).toMatchObject({
    type: "control_response",
    response: { request_id: "r9", response: { behavior: "deny" } },
  })
  expect(tooLongRequestLine({ tooLong: 20_000_000, head: `{"type":"user","message":` })).toBeNull()
})
