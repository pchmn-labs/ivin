import { forgeUrlOf } from "@ivin/contracts/annotation"
import { Effect } from "effect"
import { addAnnotation } from "../../annotation/usecases/add-annotation.ts"
import { logFailure } from "../../log/usecases/log-error.ts"

export const linkCreatedPullRequest = (sessionId: string, text: string) => {
  const url = forgeUrlOf("pr", text)
  if (url === null) return Effect.void
  return addAnnotation({ _tag: "session", sessionId }, "ivin", "pr", {
    url,
    relation: "created",
    role: "subject",
  }).pipe(
    Effect.asVoid,
    Effect.catchCause((cause) => logFailure("link created pull request", cause)),
  )
}
