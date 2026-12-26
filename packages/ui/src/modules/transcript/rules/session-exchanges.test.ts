import type { TranscriptItem } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import { lastTurnMessageId, rowHolding, transcriptRows, turnWork } from "./turns.ts"

let position = 0
const base = (id: string) => ({ id, sessionId: "s1", position: position++, at: position * 1000 })
const message = (id: string, role: "user" | "assistant", text = id): TranscriptItem => ({
  ...base(id),
  type: "message",
  role,
  text,
  images: [],
  steer: false,
})
const user = (id: string) => message(id, "user")
const answer = (id: string, text?: string) => message(id, "assistant", text)
const got = (id: string, peer = "s2", more: { steer?: boolean; opensChild?: boolean } = {}) =>
  ({
    ...user(id),
    ...more,
    sender: { _tag: "session", sessionId: peer, title: peer },
  }) as TranscriptItem
const call = (id: string, name = "Bash", input: unknown = {}): TranscriptItem => ({
  ...base(id),
  type: "tool_call",
  toolCallId: id,
  name,
  kind: "other",
  input,
  status: "done",
  output: null,
})
const sent = (id: string, peer = "s2") =>
  call(id, "mcp__ivin__send_to_session", { sessionId: peer, text: id })

const outline = (items: ReadonlyArray<TranscriptItem>) =>
  transcriptRows(items).map((row) => {
    if (row.type === "item") return row.id
    if (row.type === "exchange") return { with: row.peerId, holds: row.itemIds }
    return {
      work: row.itemIds,
      answer: row.answerIds,
      ...(row.exchanges && { holds: row.exchanges.flatMap(({ itemIds }) => itemIds) }),
    }
  })

test("messages two sessions exchange in a row are one row, and the turns between them join the last one's work", () => {
  expect(
    outline([
      user("u1"),
      sent("s1"),
      answer("a1"),
      got("g1"),
      call("c1"),
      sent("s2"),
      answer("a2"),
      got("g2"),
      call("c2"),
      answer("a3"),
    ]),
  ).toEqual([
    "u1",
    { work: ["s1"], answer: ["a1"] },
    { with: "s2", holds: ["s1", "g1", "s2", "g2"] },
    { work: ["c1", "s2", "a2", "c2"], answer: ["a3"] },
  ])
})

test("a turn that asks the user something stays in view and cuts the exchange", () => {
  const rows = (question: TranscriptItem) =>
    outline([user("u1"), got("g1"), question, got("g2"), answer("a2")])
  const cut = (id: string) => [
    "u1",
    { work: [], answer: [] },
    { with: "s2", holds: ["g1"] },
    { work: [], answer: [id] },
    { with: "s2", holds: ["g2"] },
    { work: [], answer: ["a2"] },
  ]

  expect(rows(answer("q1", "Three choices:\n\n**Do you agree?**\n\nI wait."))).toEqual(cut("q1"))
  expect(rows({ ...base("stop"), type: "interruption" })).toEqual(cut("stop"))
})

test("the user's own message cuts the exchange, and the next one continues it", () => {
  const rows = transcriptRows([
    user("u1"),
    got("g1"),
    answer("a1"),
    user("u2"),
    got("g2"),
    answer("a2"),
  ])

  expect(rows.flatMap((row) => (row.type === "exchange" ? [row.continues] : []))).toEqual([
    undefined,
    true,
  ])
})

test("messages exchanged within a turn show with its answer, a steer included", () => {
  expect(
    outline([user("u1"), sent("s1"), got("g1", "s2", { steer: true }), call("c1"), answer("a1")]),
  ).toEqual(["u1", { work: ["s1", "c1"], answer: ["a1"], holds: ["s1", "g1"] }])
})

test("each session has its own row", () => {
  expect(outline([user("u1"), got("g1"), answer("a1"), got("g2", "s3"), answer("a2")])).toEqual([
    "u1",
    { work: [], answer: [] },
    { with: "s2", holds: ["g1"] },
    { with: "s3", holds: ["g2"] },
    { work: ["a1"], answer: ["a2"] },
  ])
})

test("a child session's task stays a message of its own", () => {
  expect(outline([got("task", "s2", { opensChild: true }), answer("a1")])).toEqual([
    "task",
    { work: [], answer: ["a1"] },
  ])
})

test("a jump to a sent message finds the exchange, not the tool call in the turn's work", () => {
  const rows = transcriptRows([user("u1"), sent("s1"), answer("a1"), got("g1"), answer("a2")])

  expect(rows[rowHolding(rows, "s1")]?.type).toBe("exchange")
})

test("turns drawn as one are timed without the waits between them", () => {
  const at = (item: TranscriptItem, seconds: number) => ({ ...item, at: seconds * 1000 })
  const work = turnWork(
    "w",
    [],
    [at(got("g1"), 0), at(answer("a1"), 10), at(got("g2"), 600), at(answer("a2"), 605)],
  )

  expect(work).toMatchObject({ startAt: 600_000, elapsed: 15_000 })
})

test("what the user writes while the agent works keeps its answer in view and cuts the exchange", () => {
  const steer: TranscriptItem = { ...message("steer", "user"), steer: true } as TranscriptItem

  expect(outline([user("u1"), got("g1"), steer, answer("a1"), got("g2"), answer("a2")])).toEqual([
    "u1",
    { work: [], answer: [] },
    { with: "s2", holds: ["g1"] },
    { work: ["steer"], answer: ["a1"] },
    { with: "s2", holds: ["g2"] },
    { work: [], answer: ["a2"] },
  ])
})

test("an older page that brings an exchange's first messages is not a new turn", () => {
  const items = [got("g1"), answer("a1"), got("g2"), answer("a2")]

  expect(lastTurnMessageId(transcriptRows(items))).toBe("g2")
  expect(lastTurnMessageId(transcriptRows(items.slice(2)))).toBe("g2")
})

test("a message Antigravity sends is part of the exchange, and one sent by another server's tool is not", () => {
  const viaMcp = (id: string, ServerName: string) =>
    call(id, "call_mcp_tool", {
      ServerName,
      ToolName: "send_to_session",
      Arguments: { sessionId: "s2", text: id },
    })

  expect(
    outline([
      user("u1"),
      viaMcp("s1", "ivin"),
      viaMcp("s2", "other"),
      call("s3", "mcp__other__send_to_session", { sessionId: "s2", text: "s3" }),
      answer("a1"),
    ]),
  ).toEqual(["u1", { work: ["s1", "s2", "s3"], answer: ["a1"], holds: ["s1"] }])
})
