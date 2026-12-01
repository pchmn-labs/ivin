import type { ReviewComment } from "@ivin/contracts/review-comment"
import { Context, type Effect } from "effect"

export class ReviewCommentStore extends Context.Service<
  ReviewCommentStore,
  {
    readonly find: (id: string) => Effect.Effect<ReviewComment | null>
    // True when the session is stored, archived sessions included.
    readonly sessionExists: (sessionId: string) => Effect.Effect<boolean>
    // Oldest first.
    readonly list: (sessionId: string) => Effect.Effect<readonly ReviewComment[]>
    readonly save: (comment: ReviewComment) => Effect.Effect<void>
    readonly remove: (id: string) => Effect.Effect<void>
    readonly removeBySession: (sessionId: string) => Effect.Effect<void>
  }
>()("ivin/server/ReviewCommentStore") {}
