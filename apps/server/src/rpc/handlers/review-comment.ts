import { ReviewCommentRpcs } from "@ivin/contracts/review-comment"
import { Layer } from "effect"
import { layerSqliteReviewCommentStore } from "../../modules/review-comment/adapters/sqlite-review-comment-store.ts"
import { addReviewComment } from "../../modules/review-comment/usecases/add-review-comment.ts"
import { clearReviewComments } from "../../modules/review-comment/usecases/clear-review-comments.ts"
import { listReviewComments } from "../../modules/review-comment/usecases/list-review-comments.ts"
import { removeReviewComment } from "../../modules/review-comment/usecases/remove-review-comment.ts"
import { layerReviewCommentFeed } from "../../modules/review-comment/usecases/review-comment-feed.ts"
import { updateReviewComment } from "../../modules/review-comment/usecases/update-review-comment.ts"
import { watchReviewComments } from "../../modules/review-comment/usecases/watch-review-comments.ts"
import { logFailures } from "./log-failures.ts"

export const layerReviewCommentAdapters = Layer.mergeAll(
  layerSqliteReviewCommentStore,
  layerReviewCommentFeed,
)

export const layerReviewCommentServices = layerReviewCommentAdapters

export const reviewCommentHandlers = ReviewCommentRpcs.toLayer(
  logFailures(
    ReviewCommentRpcs.of({
      "reviewComment.add": addReviewComment,
      "reviewComment.update": ({ id, text }) => updateReviewComment(id, text),
      "reviewComment.remove": ({ id }) => removeReviewComment(id),
      "reviewComment.clear": ({ sessionId }) => clearReviewComments(sessionId),
      "reviewComment.list": ({ sessionId }) => listReviewComments(sessionId),
      "reviewComment.watch": ({ sessionId }) => watchReviewComments(sessionId),
    }),
  ),
)
