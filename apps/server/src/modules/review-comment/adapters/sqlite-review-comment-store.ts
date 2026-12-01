import { ReviewComment } from "@ivin/contracts/review-comment"
import { DateTime, Effect, Layer } from "effect"
import { Database } from "../../../shared/adapters/database.ts"
import {
  makeRowDecoding,
  parseJson,
  rowDecoder,
  type Report,
} from "../../../shared/adapters/row-decoding.ts"
import { ReviewCommentStore } from "../usecases/review-comment-store.ts"

interface ReviewCommentRow {
  id: string
  session_id: string
  path: string
  kind: string
  quote: string
  start: string
  text: string
  created_at: number
  updated_at: number
}

const COLUMNS = "id, session_id, path, kind, quote, start, text, created_at, updated_at"

const decodeReviewComment = rowDecoder(ReviewComment, "review comment")

const toReviewComment = (row: ReviewCommentRow, report: Report) => {
  const quote = parseJson(row.quote, "review comment", row.id, report)
  const start = parseJson(row.start, "review comment", row.id, report)
  if (quote === undefined || start === undefined) return undefined
  return decodeReviewComment(
    {
      id: row.id,
      sessionId: row.session_id,
      path: row.path,
      kind: row.kind,
      quote,
      start,
      text: row.text,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    row.id,
    report,
  )
}

export const layerSqliteReviewCommentStore = Layer.effect(ReviewCommentStore)(
  Effect.gen(function* () {
    const db = yield* Database
    const decoding = makeRowDecoding()
    return {
      sessionExists: (sessionId) =>
        Effect.sync(
          () => db.prepare("SELECT 1 FROM sessions WHERE id = ?").get(sessionId) !== undefined,
        ),
      find: (id) =>
        decoding((report) => {
          const row = db.prepare(`SELECT ${COLUMNS} FROM review_comments WHERE id = ?`).get(id) as
            | ReviewCommentRow
            | undefined
          return (row && toReviewComment(row, report)) ?? null
        }),
      list: (sessionId) =>
        decoding((report) =>
          (
            db
              .prepare(
                `SELECT ${COLUMNS} FROM review_comments WHERE session_id = ? ORDER BY created_at, rowid`,
              )
              .all(sessionId) as unknown as ReviewCommentRow[]
          )
            .map((row) => toReviewComment(row, report))
            .filter((comment) => comment !== undefined),
        ),
      save: (comment) =>
        Effect.sync(() => {
          db.prepare(
            `INSERT INTO review_comments (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`,
          ).run(
            comment.id,
            comment.sessionId,
            comment.path,
            comment.kind,
            JSON.stringify(comment.quote),
            JSON.stringify(comment.start),
            comment.text,
            DateTime.toEpochMillis(comment.createdAt),
            DateTime.toEpochMillis(comment.updatedAt),
          )
        }),
      remove: (id) =>
        Effect.sync(() => {
          db.prepare("DELETE FROM review_comments WHERE id = ?").run(id)
        }),
      removeBySession: (sessionId) =>
        Effect.sync(() => {
          db.prepare("DELETE FROM review_comments WHERE session_id = ?").run(sessionId)
        }),
    }
  }),
)
