import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import { Cause, Effect, Exit } from "effect"
import { AtomRegistry } from "effect/reactivity"
import { useCallback, useContext, useMemo } from "react"
import type { UiHost } from "@ivin/plugin-api/ui"
import { removeAnnotationAtom } from "../../modules/annotation/atoms/remove-annotation.ts"
import { removeAnnotationFailure } from "../../modules/annotation/rules/failure-message.ts"
import { sessionAnnotationsOf } from "../../modules/annotation/atoms/list-annotations.ts"
import { shownAgentToolsAtom } from "../../modules/plugin/atoms/contributions.ts"
import { agentToolLabel } from "../../modules/transcript/rules/agent-tool-call.ts"
import { transcriptItemsOf } from "../../modules/transcript/atoms/get-items-by-id.ts"
import { useJumpToItem } from "../../modules/transcript/hooks/use-jump-to-item.ts"
import { taskOf } from "../../modules/transcript/atoms/background-tasks.ts"
import { readToolCallOf } from "../../modules/transcript/atoms/read-tool-call.ts"
import { toolCallFailure } from "../../modules/transcript/rules/tool-call-failure.ts"
import { useSessionConversation } from "../../modules/transcript/hooks/use-session-conversation.ts"
import { useTaskOutput } from "../../modules/transcript/hooks/use-task-output.ts"

const useAnnotations: UiHost["useAnnotations"] = (sessionId, kind) => {
  const annotations = useAtomValue(sessionAnnotationsOf(sessionId).items)
  return useMemo(() => annotations.filter((a) => a.kind === kind), [annotations, kind])
}

const useRemoveAnnotation: UiHost["useRemoveAnnotation"] = () => {
  const remove = useAtomSet(removeAnnotationAtom, { mode: "promiseExit" })
  return async (id) => {
    const exit = await remove({ id })
    return Exit.isFailure(exit) ? removeAnnotationFailure(Cause.squash(exit.cause)) : undefined
  }
}

const useHostJumpToItem: UiHost["useJumpToItem"] = () => {
  const jump = useJumpToItem()
  return useCallback(
    (sessionId, itemId, options) => jump(sessionId, itemId, undefined, options?.light),
    [jump],
  )
}

const useReadToolCall: UiHost["useReadToolCall"] = () => {
  const registry = useContext(RegistryContext)
  return useCallback(
    async (sessionId, itemId) => {
      const atom = readToolCallOf(`${sessionId}\n${itemId}`)
      registry.set(atom, { sessionId, itemId })
      const exit = await Effect.runPromiseExit(
        AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }),
      )
      return Exit.isSuccess(exit)
        ? { item: exit.value }
        : { failure: toolCallFailure(Cause.squash(exit.cause)) }
    },
    [registry],
  )
}

const useTask: UiHost["useTask"] = (sessionId, taskId) => useAtomValue(taskOf(sessionId)(taskId))

const useAgentToolLabel: UiHost["useAgentToolLabel"] = (item) => {
  const tools = useAtomValue(shownAgentToolsAtom)
  return useMemo(() => agentToolLabel(item, tools), [item, tools])
}

const useTranscriptItems: UiHost["useTranscriptItems"] = (sessionId, itemIds) =>
  useAtomValue(transcriptItemsOf(sessionId, itemIds))

export const transcriptHost = {
  useAnnotations,
  useRemoveAnnotation,
  useJumpToItem: useHostJumpToItem,
  useReadToolCall,
  useTask,
  useAgentToolLabel,
  useTranscriptItems,
  useSessionConversation,
  useTaskOutput,
} satisfies Partial<UiHost>
