import { SessionMessageDenied } from "@ivin/contracts/session"
import type { PluginApproval } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { logFailure } from "../../log/usecases/log-error.ts"
import { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import { setSetting } from "../../setting/usecases/set-setting.ts"
import { reachSession } from "./reach-session.ts"
import { type SentBy, sendMessage } from "./send-message.ts"
import { SessionMessageGrants } from "./session-message-grants.ts"
import { SessionRuns } from "./session-runs.ts"

const deny = { id: "deny", label: "Deny", deny: true }

export const pastDepthNote = (limit: number) =>
  `Agents have sent ${limit} message${limit === 1 ? "" : "s"} in a row to each other without one from you.`

const approvalOf = (title: string, depthLimit: number | null, text: string): PluginApproval =>
  depthLimit === null
    ? {
        plugin: "ivin",
        title: `Send a message to the session "${title}"`,
        detail: text,
        choices: [
          { id: "session", label: "Allow for this session" },
          { id: "always", label: "Always allow" },
          deny,
        ],
      }
    : {
        plugin: "ivin",
        title: `Send a message to the session "${title}"`,
        detail: `${pastDepthNote(depthLimit)}\n\n${text}`,
        choices: [{ id: "session", label: "Allow" }, deny],
      }

// Once allowed, a message is sent even when the client stops waiting; the approval before it is not.
const send = (sessionId: string, text: string, sentBy?: SentBy) =>
  Effect.uninterruptible(sendMessage(sessionId, crypto.randomUUID(), text, [], undefined, sentBy))

// Outside a session (`fromSessionId` undefined) the user sends it from their shell, with no sender.
export const sendToSession = (sessionId: string, fromSessionId: string | undefined, text: string) =>
  Effect.gen(function* () {
    if (fromSessionId === undefined) {
      return yield* send(sessionId, text)
    }
    const { from, to } = yield* reachSession(fromSessionId, sessionId)
    const sender = { _tag: "session" as const, sessionId: from.id, title: from.title }
    const runs = yield* SessionRuns
    // No agent at work: the user sent it from the session's terminal, so nothing asks.
    if (!(yield* runs.acting(from.id))) {
      return yield* send(sessionId, text, { sender })
    }
    const grants = yield* SessionMessageGrants
    const related = from.parentSessionId === to.id || to.parentSessionId === from.id
    const allowed = related || (yield* grants.has(from.id, to.id))
    const { agents } = yield* (yield* CurrentSettings).get
    let chainDepth = (yield* runs.chainDepth(from.id)) + 1
    const pastDepth = agents.sessionMessageDepth > 0 && chainDepth > agents.sessionMessageDepth
    if (pastDepth || (agents.sessionMessages === "ask" && !allowed)) {
      const choice = yield* runs.ask(
        from.id,
        approvalOf(to.title, pastDepth ? agents.sessionMessageDepth : null, text),
      )
      if (choice === null || choice === "deny") {
        return yield* new SessionMessageDenied({ sessionId })
      }
      if (choice === "always") {
        yield* setSetting("agents.sessionMessages", "allow").pipe(
          Effect.catchCause((cause) => logFailure("allow messages between sessions", cause)),
        )
      }
      if (!pastDepth) yield* grants.grant(from.id, to.id)
      // The user answering counts as their message in the chain.
      if (pastDepth) chainDepth = 1
    }
    return yield* send(sessionId, text, { sender, chainDepth })
  })
