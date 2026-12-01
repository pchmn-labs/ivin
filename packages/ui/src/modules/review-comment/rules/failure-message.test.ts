import { expect, test } from "vitest"
import { updateReviewCommentFailure } from "./failure-message.ts"

test("a comment that is gone cannot be saved again", () => {
  expect(updateReviewCommentFailure({ _tag: "ReviewCommentNotFound", id: "c1" }).retryable).toBe(
    false,
  )
})

test("any other error can be retried", () => {
  expect(updateReviewCommentFailure(new Error("socket closed")).retryable).toBe(true)
})
