import {
  useAtom,
  useAtomRefresh,
  useAtomSet,
  useAtomValue,
  RegistryContext,
} from "@effect/atom-react"
import { Cause, Exit } from "effect"
import { AsyncResult } from "effect/reactivity"
import { useEffect, useMemo, useCallback, useContext } from "react"
import { type AgentCommand, awaitsFirstAgent, type Harness } from "@ivin/contracts/session"
import {
  type AccountUsageReading,
  type AgentCommandListing,
  type Draft,
  type UiHost,
} from "@ivin/plugin-api/ui"
import { answerApprovalAtom } from "../../modules/session/atoms/answer-approval.ts"
import { answerQuestionAtom } from "../../modules/session/atoms/answer-question.ts"
import { openSessionsAtom } from "../../modules/session/atoms/open-sessions.ts"
import { parentSessionOf } from "../../modules/session/atoms/parent-session.ts"
import { restoreSessionAtom } from "../../modules/session/atoms/restore-session.ts"
import { sessionActionFailureOf } from "../../modules/session/atoms/session-action-failure.ts"
import {
  useAllSessionsActions,
  useSessionActions,
} from "../../modules/session/hooks/use-session-actions.ts"
import { useSessionLocation } from "../../modules/session/hooks/use-session-location.ts"
import { draftOf } from "../../modules/session/atoms/draft.ts"
import { quoteInDraft } from "../../modules/session/atoms/quote-in-draft.ts"
import { interruptSessionAtom } from "../../modules/session/atoms/interrupt-session.ts"
import { renameFailureOf, renameSessionAtom } from "../../modules/session/atoms/rename-session.ts"
import { sendMessageAtom } from "../../modules/session/atoms/send-message.ts"
import { sendFailureOf } from "../../modules/session/atoms/send-failure.ts"
import { sendNowAtom, sendNowFailureOf } from "../../modules/session/atoms/send-now.ts"
import {
  withdrawMessageAtom,
  withdrawMessageFailureOf,
} from "../../modules/session/atoms/withdraw-message.ts"
import { takeUnreadMessagesAtom } from "../../modules/session/atoms/take-unread-messages.ts"
import {
  recallFailureOf,
  recallMessageOf,
  recallOf,
} from "../../modules/session/atoms/recall-message.ts"
import { showsRecalledMessage } from "../../modules/session/rules/recall.ts"
import { sendMessageFailure } from "../../modules/session/rules/failure-message.ts"
import { setRunOptionsAtom } from "../../modules/session/atoms/set-run-options.ts"
import { setHarnessAtom } from "../../modules/session/atoms/set-harness.ts"
import { tellParentOf } from "../../modules/session/atoms/tell-parent.ts"
import { workingFolderChoiceOf } from "../../modules/session/atoms/working-folder-choice.ts"
import {
  answerApprovalFailure,
  answerQuestionFailure,
  setRunOptionsFailure,
  setHarnessFailure,
} from "../../modules/session/rules/failure-message.ts"
import {
  isInstalled,
  listHarnessesAtom,
  runOptionsOf,
} from "../../modules/server/atoms/list-harnesses.ts"
import { agentCommandsOf } from "../../modules/session/atoms/list-agent-commands.ts"
import { accountUsageOf } from "../../modules/session/atoms/read-account-usage.ts"
import {
  accountUsageFailure,
  agentCommandsFailure,
} from "../../modules/session/rules/agent-commands.ts"
import { HARNESSES } from "../../modules/session/rules/harnesses.ts"
import {
  pendingApprovalOf,
  pendingQuestionOf,
} from "../../modules/transcript/atoms/get-pending-items.ts"
import { usageOf } from "../../modules/transcript/atoms/get-usage.ts"
import { contractSession } from "../../modules/session/rules/plugin-session.ts"
import { NO_PROJECT, failureOf, useOpenSession, useSessionProjectPath } from "./shared.ts"

const agentCommandListing = (
  result: AsyncResult.AsyncResult<ReadonlyArray<AgentCommand> | null, unknown>,
  harness: Harness | undefined,
): AgentCommandListing => {
  if (AsyncResult.isSuccess(result))
    return result.value === null ? { kind: "none" } : { kind: "listed", commands: result.value }
  if (AsyncResult.isFailure(result) && !result.waiting)
    return {
      kind: "failed",
      failure: agentCommandsFailure(harness === undefined ? "the agent" : HARNESSES[harness].name),
    }
  return { kind: "loading" }
}

const accountUsageReading = (
  result: AsyncResult.AsyncResult<string, unknown>,
  harness: Harness | undefined,
): AccountUsageReading => {
  if (result.waiting || AsyncResult.isInitial(result)) return { kind: "loading" }
  if (AsyncResult.isSuccess(result)) return { kind: "read", text: result.value }
  return {
    kind: "failed",
    failure: accountUsageFailure(
      Cause.squash(result.cause),
      harness === undefined ? "the agent" : HARNESSES[harness].name,
    ),
  }
}

const useSessions: UiHost["useSessions"] = () => useAtomValue(openSessionsAtom)

const useParentSession: UiHost["useParentSession"] = (sessionId) =>
  useAtomValue(parentSessionOf(sessionId))

const useRestoreSession: UiHost["useRestoreSession"] = () => {
  const registry = useContext(RegistryContext)
  const restore = useAtomSet(restoreSessionAtom, { mode: "promiseExit" })
  return async (session) => {
    await restore({ projectPath: session.projectPath, sessionId: session.id })
    return registry.get(sessionActionFailureOf(session.id))
  }
}

const usePendingApproval: UiHost["usePendingApproval"] = (sessionId) =>
  useAtomValue(pendingApprovalOf(sessionId))

const usePendingQuestion: UiHost["usePendingQuestion"] = (sessionId) =>
  useAtomValue(pendingQuestionOf(sessionId))

const useUsage: UiHost["useUsage"] = (sessionId) => {
  const result = useAtomValue(usageOf(sessionId))
  return AsyncResult.isSuccess(result) ? result.value : null
}

const useAnswerApproval: UiHost["useAnswerApproval"] = (sessionId) => {
  const projectPath = useSessionProjectPath(sessionId)
  const answer = useAtomSet(answerApprovalAtom, { mode: "promiseExit" })
  return async ({ requestId, allow, choice }) => {
    const exit = await answer({
      projectPath,
      sessionId,
      requestId,
      allow,
      ...(choice === undefined ? {} : { choice }),
    })
    return Exit.isFailure(exit) ? answerApprovalFailure(Cause.squash(exit.cause)) : undefined
  }
}

const useAnswerQuestion: UiHost["useAnswerQuestion"] = (sessionId) => {
  const projectPath = useSessionProjectPath(sessionId)
  const answer = useAtomSet(answerQuestionAtom, { mode: "promiseExit" })
  return async ({ requestId, answers }) => {
    const exit = await answer({ projectPath, sessionId, requestId, answers })
    return Exit.isFailure(exit) ? answerQuestionFailure(Cause.squash(exit.cause)) : undefined
  }
}

const useHostSessionActions: UiHost["useSessionActions"] = (session) =>
  useSessionActions(contractSession(session))

const useHostAllSessionsActions: UiHost["useAllSessionsActions"] = (sessions) =>
  useAllSessionsActions(sessions.map(contractSession))

const useRenameSession: UiHost["useRenameSession"] = (session) => {
  const rename = useAtomSet(renameSessionAtom)
  const failure = useAtomValue(renameFailureOf(session.id))
  const run = (title: string) =>
    rename({ projectPath: session.projectPath, sessionId: session.id, title })
  return {
    rename: run,
    failure: failure && {
      message: failure.text,
      ...(failure.retryable && { onRetry: () => run(failure.title) }),
    },
  }
}

const useHostSessionLocation: UiHost["useSessionLocation"] = (session) =>
  useSessionLocation(contractSession(session))

const useDraft: UiHost["useDraft"] = (sessionId) => useAtom(draftOf(sessionId))

const useQuoteInDraft: UiHost["useQuoteInDraft"] = () => {
  const registry = useContext(RegistryContext)
  return useCallback((sessionId, quote) => quoteInDraft(registry, sessionId, quote), [registry])
}

const useSendMessage: UiHost["useSendMessage"] = (sessionId) => {
  const session = useOpenSession(sessionId)
  const choice = useAtomValue(workingFolderChoiceOf(sessionId))
  const tellParent = useAtomValue(tellParentOf(sessionId))
  const sendMessage = useAtomSet(sendMessageAtom)
  const failure = useAtomValue(sendFailureOf(sessionId))
  const send = (draft: Draft) => {
    const first = session !== undefined && !session.started
    sendMessage({
      projectPath: session?.projectPath ?? NO_PROJECT,
      sessionId,
      draft,
      ...(first && { workingFolder: choice }),
      ...(session?.parentSessionId != null && { tellParent }),
    })
  }
  return {
    send,
    failure: failure && {
      message: failure.text,
      ...(failure.retryable && { onRetry: () => send(failure.draft) }),
    },
  }
}

const useTellParent: UiHost["useTellParent"] = (sessionId) => {
  const session = useOpenSession(sessionId)
  const [tellParent, setTellParent] = useAtom(tellParentOf(sessionId))
  const parentId = session?.parentSessionId ?? null
  // From the send on, the choice is made, though `started` stays false until the agent starts.
  const open =
    session !== undefined &&
    (session.status === "idle" || session.status === "failed") &&
    awaitsFirstAgent(session)
  return parentId === null || !open ? null : { parentId, tellParent, setTellParent }
}

const useFirstMessageFailure: UiHost["useFirstMessageFailure"] = (sessionId) => {
  const failure = useOpenSession(sessionId)?.firstMessageFailure ?? null
  return failure && { message: failure.message, text: sendMessageFailure(failure.error).text }
}

const useRecallMessage: UiHost["useRecallMessage"] = (sessionId) => {
  const session = useOpenSession(sessionId)
  const run = useAtomSet(recallMessageOf(sessionId))
  const draft = useAtomValue(draftOf(sessionId))
  const recalling = showsRecalledMessage(useAtomValue(recallOf(sessionId)), draft)
  const [failure, setFailure] = useAtom(recallFailureOf(sessionId))
  // A failure stays with the draft it was about: a draft the user changes drops it.
  useEffect(() => {
    if (!recalling) setFailure(null)
  }, [draft])
  const recall = (direction: "older" | "newer") =>
    run({
      projectPath: session?.projectPath ?? NO_PROJECT,
      lastImageNumber: session?.lastImageNumber ?? 0,
      direction,
    })
  return {
    recall,
    recalling,
    failure: failure && {
      message: failure.text,
      ...(failure.retryable && { onRetry: () => recall("older") }),
    },
  }
}

const useTakeUnreadMessages: UiHost["useTakeUnreadMessages"] = (sessionId) => {
  const session = useOpenSession(sessionId)
  const take = useAtomSet(takeUnreadMessagesAtom)
  const ids = session?.unreadMessages.map((message) => message.id).join(",")
  useEffect(() => {
    if (session === undefined) return
    take({
      sessionId,
      lastImageNumber: session.lastImageNumber,
      messages: session.unreadMessages,
    })
  }, [sessionId, ids, session !== undefined])
}

const useInterruptSession: UiHost["useInterruptSession"] = (sessionId) => {
  const projectPath = useSessionProjectPath(sessionId)
  const interrupt = useAtomSet(interruptSessionAtom)
  return () => interrupt({ projectPath, sessionId })
}

const useSendNow: UiHost["useSendNow"] = (sessionId) => {
  const projectPath = useSessionProjectPath(sessionId)
  const run = useAtomSet(sendNowAtom)
  const failure = useAtomValue(sendNowFailureOf(sessionId))
  const sendNow = () => run({ projectPath, sessionId })
  return {
    sendNow,
    failure: failure && {
      message: failure.text,
      ...(failure.retryable && { onRetry: sendNow }),
    },
  }
}

const useWithdrawMessage: UiHost["useWithdrawMessage"] = (sessionId) => {
  const projectPath = useSessionProjectPath(sessionId)
  const run = useAtomSet(withdrawMessageAtom)
  const failure = useAtomValue(withdrawMessageFailureOf(sessionId))
  const withdraw = (messageId: string) => run({ projectPath, sessionId, messageId })
  return {
    withdraw,
    failure: failure && {
      message: failure.text,
      ...(failure.retryable && { onRetry: () => withdraw(failure.messageId) }),
    },
  }
}

const useOfferedRunOptions: UiHost["useOfferedRunOptions"] = (sessionId) => {
  const harness = useOpenSession(sessionId)?.harness
  // Any harness while the session loads: the hook must read an atom on every render.
  const offered = AsyncResult.getOrElse(useAtomValue(runOptionsOf(harness ?? "claude")), () => null)
  return harness === undefined ? null : offered
}

const useHarnesses: UiHost["useHarnesses"] = () => {
  const list = AsyncResult.getOrElse(useAtomValue(listHarnessesAtom), () => null)
  return useMemo(
    () =>
      (list?.harnesses ?? []).map((check) => ({
        harness: check.id,
        installed: isInstalled(check),
      })),
    [list],
  )
}

const useSetHarness: UiHost["useSetHarness"] = (sessionId) => {
  const projectPath = useSessionProjectPath(sessionId)
  const set = useAtomSet(setHarnessAtom, { mode: "promiseExit" })
  return async (harness) =>
    failureOf(await set({ projectPath, sessionId, harness }), setHarnessFailure)
}

const useSetRunOptions: UiHost["useSetRunOptions"] = (sessionId) => {
  const projectPath = useSessionProjectPath(sessionId)
  const set = useAtomSet(setRunOptionsAtom, { mode: "promiseExit" })
  return async (options) =>
    failureOf(await set({ projectPath, sessionId, options }), (error) =>
      setRunOptionsFailure(error, options),
    )
}

const useAgentCommands: UiHost["useAgentCommands"] = (sessionId) => {
  const session = useOpenSession(sessionId)
  const atom = agentCommandsOf(sessionId)
  const result = useAtomValue(atom)
  const refresh = useAtomRefresh(atom)
  return { listing: agentCommandListing(result, session?.harness), refresh }
}

const useAccountUsage: UiHost["useAccountUsage"] = (sessionId) => {
  const session = useOpenSession(sessionId)
  const atom = accountUsageOf(sessionId)
  const result = useAtomValue(atom)
  const refresh = useAtomRefresh(atom)
  return { reading: accountUsageReading(result, session?.harness), refresh }
}

export const sessionHost = {
  useSessions,
  useParentSession,
  useRestoreSession,
  useSession: useOpenSession,
  usePendingApproval,
  usePendingQuestion,
  useUsage,
  useAnswerApproval,
  useAnswerQuestion,
  useSessionActions: useHostSessionActions,
  useAllSessionsActions: useHostAllSessionsActions,
  useRenameSession,
  useSessionLocation: useHostSessionLocation,
  useDraft,
  useQuoteInDraft,
  useSendMessage,
  useTellParent,
  useFirstMessageFailure,
  useRecallMessage,
  useTakeUnreadMessages,
  useInterruptSession,
  useSendNow,
  useWithdrawMessage,
  useOfferedRunOptions,
  useHarnesses,
  useSetHarness,
  useSetRunOptions,
  useAgentCommands,
  useAccountUsage,
} satisfies Partial<UiHost>
