import { expect, test } from "vitest"
import { sentMessages } from "./sent-messages.ts"

const event = (id: string, text: string, imageIds: string[] = []) => ({
  id,
  sessionId: "s",
  text,
  images: imageIds.map((imageId, index) => ({
    id: imageId,
    number: index + 1,
    mediaType: "image/png" as const,
  })),
})

test("a text sent again right after itself is kept once, images or not", () => {
  const listed = sentMessages([
    event("a", "go"),
    event("b", "go"),
    event("c", "other"),
    event("d", "go"),
    event("e", "[Image #1]", ["i1"]),
    event("f", "[Image #1]", ["i2"]),
  ])
  expect(listed.map((message) => message.id)).toEqual(["a", "c", "d", "e"])
})
