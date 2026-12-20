import type { Session, TranscriptEvent } from "@ivin/plugin-api/server"
import {
  createdPrUrls,
  createsPullRequest,
  mayCreateOrPush,
  pushesBranch,
} from "../rules/created-prs.ts"
import { report, type GithubState } from "./state.ts"
import { adoptPr } from "./adopt-pr.ts"
import { speedUpAfterPush } from "./speed-up-after-push.ts"

const track = (calls: Map<string, Set<string>>, sessionId: string, toolCallId: string) =>
  calls.set(sessionId, (calls.get(sessionId) ?? new Set()).add(toolCallId))

const shortened = (event: TranscriptEvent): boolean =>
  event.type === "tool_call"
    ? Array.isArray(event.inputSizes) && event.inputSizes.length > 0
    : event.type === "tool_result" &&
      typeof event.output === "string" &&
      typeof event.outputSize === "number" &&
      event.outputSize > event.output.length

const READ_RETRY_FIRST = 50
const READ_RETRY_MAX = 2_000

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve()
    const stop = () => {
      clearTimeout(timer)
      resolve()
    }
    let timer: ReturnType<typeof setTimeout>
    timer = setTimeout(() => {
      signal.removeEventListener("abort", stop)
      resolve()
    }, ms)
    signal.addEventListener("abort", stop, { once: true })
  })

// Null when the stored event is gone; a read that fails is tried again while the plugin runs.
const wholeEvent = async (
  github: GithubState,
  event: TranscriptEvent,
): Promise<TranscriptEvent | null> => {
  if (!shortened(event)) return event
  let delay = READ_RETRY_FIRST
  let reported = false
  for (;;) {
    try {
      return (await github.ctx.transcript.getEvent(event.id)) ?? null
    } catch (error) {
      if (github.ctx.signal.aborted) return null
      if (!reported) {
        report("whole event", error)
        reported = true
      }
      await wait(delay, github.ctx.signal)
      if (github.ctx.signal.aborted) return null
      delay = Math.min(delay * 2, READ_RETRY_MAX)
    }
  }
}

const handle = async (github: GithubState, session: Session, event: TranscriptEvent) => {
  const { creating, pushing } = github
  const toolCallId = event.toolCallId
  if (typeof toolCallId !== "string") return
  if (event.type === "tool_call") {
    if (typeof event.name !== "string" || !mayCreateOrPush(event.name)) return
    const whole = await wholeEvent(github, event)
    if (whole === null) return
    if (typeof whole.name === "string" && createsPullRequest(whole.name, whole.input)) {
      creating.set(session.id, (creating.get(session.id) ?? new Map()).set(toolCallId, whole.name))
    }
    if (pushesBranch(whole.input)) track(pushing, session.id, toolCallId)
  } else if (event.type === "tool_result") {
    if (pushing.get(session.id)?.delete(toolCallId) === true && event.isError !== true) {
      speedUpAfterPush(github, session).catch((error) => report("push", error))
    }
    const calls = creating.get(session.id)
    if (calls === undefined || !calls.has(toolCallId)) return
    if (event.isError === true) {
      calls.delete(toolCallId)
      return
    }
    const toolName = calls.get(toolCallId)!
    const whole = await wholeEvent(github, event)
    calls.delete(toolCallId)
    if (whole === null || whole.isError === true || typeof whole.output !== "string") return
    for (const url of createdPrUrls(toolName, whole.output)) {
      adoptPr(github, session, url, "created").catch((error) =>
        report("created pull request", error),
      )
    }
  }
}

// Adopts the pull requests the agent creates, and polls sooner after it pushes.
export const followToolCalls = (github: GithubState, session: Session, event: TranscriptEvent) => {
  const previous = github.following.get(session.id) ?? Promise.resolve()
  const next = previous
    .then(() => handle(github, session, event))
    .catch((error) => report("tool calls", error))
  github.following.set(session.id, next)
  void next.then(() => {
    if (github.following.get(session.id) === next) github.following.delete(session.id)
  })
}
