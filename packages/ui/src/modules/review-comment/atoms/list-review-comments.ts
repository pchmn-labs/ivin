import { ReviewCommentRpcs } from "@ivin/contracts/review-comment"
import { DateTime, Effect, Stream } from "effect"
import type { ReviewComment } from "@ivin/contracts/review-comment"
import { makeEntityList } from "@ivin/state/entity-list"
import { strongFamily } from "@ivin/state/strong-family"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

const oldestFirst = (a: ReviewComment, b: ReviewComment) =>
  DateTime.toEpochMillis(a.createdAt) - DateTime.toEpochMillis(b.createdAt)

export const reviewCommentsOf = strongFamily((sessionId: string) =>
  makeEntityList({
    id: (comment: ReviewComment) => comment.id,
    compare: oldestFirst,
    feed: {
      runtime: serverRuntime,
      run: (writer) =>
        Effect.gen(function* () {
          const client = yield* rpcClient(ReviewCommentRpcs)
          yield* client["reviewComment.watch"]({ sessionId }).pipe(
            Stream.runForEach((change) =>
              change._tag === "changed"
                ? writer.upsert([change.comment])
                : writer.remove(change.id),
            ),
          )
        }),
    },
  }),
)
