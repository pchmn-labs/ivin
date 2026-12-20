import { SessionRpcs } from "@ivin/contracts/session"
import type { QuestionAnswer } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { sessionsOf } from "./list-sessions.ts"

export const answerQuestionAtom = serverRuntime.fn<{
  readonly projectPath: string
  readonly sessionId: string
  readonly requestId: string
  readonly answers: readonly QuestionAnswer[] | null
}>()(
  Effect.fnUntraced(function* ({ projectPath, sessionId, requestId, answers }) {
    const client = yield* rpcClient(SessionRpcs)
    const session = yield* client["session.answerQuestion"]({ sessionId, requestId, answers })
    yield* sessionsOf(projectPath).upsert([session])
    return session
  }),
)
