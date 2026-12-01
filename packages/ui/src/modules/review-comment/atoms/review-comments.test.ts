import { expect, test, vi } from "vitest"
import type { ReviewComment } from "@ivin/contracts/review-comment"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { addReviewCommentAtom } from "./add-review-comment.ts"
import { clearReviewCommentsAtom } from "./clear-review-comments.ts"
import { reviewCommentsOf } from "./list-review-comments.ts"
import { removeReviewCommentAtom } from "./remove-review-comment.ts"
import { updateReviewCommentAtom } from "./update-review-comment.ts"

const fields = (text: string): Omit<ReviewComment, "id" | "createdAt" | "updatedAt"> => ({
  sessionId: "s1",
  path: "a.ts",
  kind: "working",
  quote: [{ kind: "added", text: "x" }],
  start: { oldLine: null, newLine: 1 },
  text,
})

const setup = async () => {
  const { registry, server } = makeTestRegistry()
  server.sessions.set("s1", makeTestSession({ id: "s1", title: "One", projectPath: "/project" }))
  const comments = reviewCommentsOf("s1")
  registry.mount(comments.items)
  registry.mount(addReviewCommentAtom)
  registry.mount(updateReviewCommentAtom)
  registry.mount(removeReviewCommentAtom)
  registry.mount(clearReviewCommentsAtom)
  const texts = () => registry.get(comments.items).map((comment) => comment.text)
  return { registry, server, comments, texts }
}

test("an added comment shows in the session's list, and clearing empties it", async () => {
  const { registry, texts } = await setup()

  registry.set(addReviewCommentAtom, fields("one"))
  registry.set(addReviewCommentAtom, fields("two"))
  await vi.waitFor(() => expect(texts()).toEqual(["one", "two"]))

  registry.set(clearReviewCommentsAtom, { sessionId: "s1" })
  await vi.waitFor(() => expect(texts()).toEqual([]))
})

test("an update shows at once and a failed one puts the old text back", async () => {
  const { registry, server, comments, texts } = await setup()
  registry.set(addReviewCommentAtom, fields("one"))
  await vi.waitFor(() => expect(texts()).toEqual(["one"]))
  const id = registry.get(comments.ids)[0]!

  registry.set(updateReviewCommentAtom, { sessionId: "s1", id, text: "edited" })
  await vi.waitFor(() => expect(texts()).toEqual(["edited"]))

  server.failNextCall("reviewComment.update")
  registry.set(updateReviewCommentAtom, { sessionId: "s1", id, text: "lost" })
  await vi.waitFor(() => expect(texts()).toEqual(["edited"]))
})

test("a failed removal brings the comment back", async () => {
  const { registry, server, comments, texts } = await setup()
  registry.set(addReviewCommentAtom, fields("one"))
  await vi.waitFor(() => expect(texts()).toEqual(["one"]))
  const id = registry.get(comments.ids)[0]!

  server.failNextCall("reviewComment.remove")
  registry.set(removeReviewCommentAtom, { sessionId: "s1", id })
  await vi.waitFor(() => expect(texts()).toEqual(["one"]))

  registry.set(removeReviewCommentAtom, { sessionId: "s1", id })
  await vi.waitFor(() => expect(texts()).toEqual([]))
})
