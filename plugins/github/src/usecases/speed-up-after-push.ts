import type { Session } from "@ivin/plugin-api/server"
import { prUrlOf, sessionTarget } from "../rules/session-annotations.ts"
import type { GithubState } from "./state.ts"

const AFTER_PUSH = 10_000

export const speedUpAfterPush = async (github: GithubState, session: Session) => {
  const now = Date.now()
  github.sessionPushedAt.set(session.id, now)
  for (const link of await github.ctx.annotations.listAll(sessionTarget(session.id), "pr")) {
    const url = prUrlOf(link)
    const pr = url === null ? undefined : github.watched.get(url)
    if (pr === undefined) continue
    pr.pushedAt = now
    pr.dueAt = Math.min(pr.dueAt, now + AFTER_PUSH)
  }
}
