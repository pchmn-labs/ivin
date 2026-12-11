import type { Session, TranscriptEvent } from "@ivin/plugin-api/server"
import { createdPrUrls, createsPullRequest, pushesBranch } from "../rules/created-prs.ts"
import { report, type GithubState } from "./state.ts"
import { adoptPr } from "./adopt-pr.ts"
import { speedUpAfterPush } from "./speed-up-after-push.ts"

const track = (calls: Map<string, Set<string>>, sessionId: string, toolCallId: string) =>
  calls.set(sessionId, (calls.get(sessionId) ?? new Set()).add(toolCallId))

// Adopts the pull requests the agent creates, and polls sooner after it pushes.
export const followToolCalls = (github: GithubState, session: Session, event: TranscriptEvent) => {
  const { creating, pushing } = github
  const toolCallId = event.toolCallId
  if (typeof toolCallId !== "string") return
  if (event.type === "tool_call") {
    if (typeof event.name === "string" && createsPullRequest(event.name, event.input)) {
      track(creating, session.id, toolCallId)
    }
    if (pushesBranch(event.input)) track(pushing, session.id, toolCallId)
  } else if (event.type === "tool_result") {
    if (pushing.get(session.id)?.delete(toolCallId) === true && event.isError !== true) {
      speedUpAfterPush(github, session).catch((error) => report("push", error))
    }
    const calls = creating.get(session.id)
    if (calls === undefined || !calls.delete(toolCallId)) return
    if (event.isError === true || typeof event.output !== "string") return
    for (const url of createdPrUrls(event.output)) {
      adoptPr(github, session, url, "created").catch((error) =>
        report("created pull request", error),
      )
    }
  }
}
