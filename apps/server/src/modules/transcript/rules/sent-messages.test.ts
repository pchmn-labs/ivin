import type { TranscriptEvent } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import { sentMessages } from "./sent-messages.ts"

type UserMessageEvent = Extract<TranscriptEvent, { type: "user_message" }>

const event = (id: string, text: string, imageIds: string[] = []): UserMessageEvent => ({
  id,
  sessionId: "s",
  sequence: 1,
  at: { epochMilliseconds: 0 },
  type: "user_message",
  text,
  images: imageIds.map((imageId, index) => ({
    id: imageId,
    number: index + 1,
    mediaType: "image/png",
  })),
})

test("a text sent again right after itself is kept once, unless it carries images", () => {
  const listed = sentMessages([
    event("a", "go"),
    event("b", "go"),
    event("c", "other"),
    event("d", "go"),
    event("e", "[Image #1]", ["i1"]),
    event("f", "[Image #1]", ["i2"]),
  ])
  expect(listed.map((message) => message.id)).toEqual(["a", "c", "d", "e", "f"])
})
