import { expect, test } from "vitest"
import { agentTextOf } from "./user-message.ts"

test("the request to tell the parent leaves a /command at the start of the message, its name ended by a space", () => {
  const text = agentTextOf({
    id: "m1",
    text: "/review",
    images: [],
    parentToTell: { sessionId: "p1", title: "Orders" },
  })
  expect(text).toMatch(/^\/review \[/)
})
