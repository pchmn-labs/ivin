import {
  RegistryContext,
  useAtom,
  useAtomRefresh,
  useAtomSet,
  useAtomValue,
} from "@effect/atom-react"
import { Cause, Effect, Exit } from "effect"
import { AsyncResult, AtomRegistry, type Atom } from "effect/reactivity"
import {
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import type { GitStatusEntry } from "@ivin/contracts/file"
import type { AgentCommand, Harness } from "@ivin/contracts/session"
import {
  UiHostProvider,
  type ActionFailure,
  type AgentCommandListing,
  type ChangeListing,
  type CommittedChangeListing,
  type Draft,
  type UiHost,
} from "@ivin/plugin-api/ui"
import { removeAnnotationAtom } from "../modules/annotation/atoms/remove-annotation.ts"
import { removeAnnotationFailure } from "../modules/annotation/rules/failure-message.ts"
import { runServerCommand } from "../modules/plugin/atoms/run-command.ts"
import { commandFailureMessage } from "../modules/plugin/rules/command-failure.ts"
import { sessionAnnotationsOf } from "../modules/annotation/atoms/list-annotations.ts"
import { projectsAtom } from "../modules/project/atoms/list-projects.ts"
import { selectedProjectAtom } from "../modules/project/atoms/selected-project.ts"
import { answerApprovalAtom } from "../modules/session/atoms/answer-approval.ts"
import { answerQuestionAtom } from "../modules/session/atoms/answer-question.ts"
import { serverStateAtom } from "../modules/server/atoms/server-state.ts"
import { sessionsOf } from "../modules/session/atoms/list-sessions.ts"
import { openSessionOf, openSessionsAtom } from "../modules/session/atoms/open-sessions.ts"
import {
  useAllSessionsActions,
  useSessionActions,
} from "../modules/session/hooks/use-session-actions.ts"
import { useSessionLocation } from "../modules/session/hooks/use-session-location.ts"
import { draftOf } from "../modules/session/atoms/draft.ts"
import { interruptSessionAtom } from "../modules/session/atoms/interrupt-session.ts"
import { renameFailureOf, renameSessionAtom } from "../modules/session/atoms/rename-session.ts"
import { sendMessageAtom } from "../modules/session/atoms/send-message.ts"
import { sendFailureOf } from "../modules/session/atoms/send-failure.ts"
import { sendNowAtom, sendNowFailureOf } from "../modules/session/atoms/send-now.ts"
import {
  withdrawMessageAtom,
  withdrawMessageFailureOf,
} from "../modules/session/atoms/withdraw-message.ts"
import { takeUnreadMessagesAtom } from "../modules/session/atoms/take-unread-messages.ts"
import {
  recallFailureOf,
  recallMessageOf,
  recallOf,
} from "../modules/session/atoms/recall-message.ts"
import { showsRecalledMessage } from "../modules/session/rules/recall.ts"
import { sendMessageFailure } from "../modules/session/rules/failure-message.ts"
import { setRunOptionsAtom } from "../modules/session/atoms/set-run-options.ts"
import { setHarnessAtom } from "../modules/session/atoms/set-harness.ts"
import { workingFolderChoiceOf } from "../modules/session/atoms/working-folder-choice.ts"
import {
  answerApprovalFailure,
  answerQuestionFailure,
  setRunOptionsFailure,
  setHarnessFailure,
} from "../modules/session/rules/failure-message.ts"
import {
  isInstalled,
  listHarnessesAtom,
  runOptionsOf,
} from "../modules/server/atoms/list-harnesses.ts"
import { agentCommandsOf } from "../modules/session/atoms/list-agent-commands.ts"
import { agentCommandsFailure } from "../modules/session/rules/agent-commands.ts"
import { HARNESSES } from "../modules/session/rules/harnesses.ts"
import { useCommandHandler } from "../modules/command/hooks/use-command-handler.ts"
import { runCommand } from "../modules/command/atoms/run-command.ts"
import { useKeyHint } from "../modules/keybinding/hooks/use-key-hint.ts"
import { tabsOf } from "../modules/tab/atoms/list-tabs.ts"
import { transcriptItemsOf } from "../modules/transcript/atoms/get-items-by-id.ts"
import { useJumpToItem } from "../modules/transcript/hooks/use-jump-to-item.ts"
import { openTabAtom } from "../modules/tab/atoms/open-tab.ts"
import { useMoveTab } from "../modules/tab/hooks/use-move-tab.ts"
import { apiTabKey } from "../modules/tab/rules/api-tab.ts"
import { useDragReorder } from "../core/components/drag-reorder/drag-reorder.ts"
import { selectedSessionIdAtom } from "../modules/tab/atoms/selected-session-id.ts"
import { folderKey, listFolderOf } from "../modules/file/atoms/list-folder.ts"
import { browsableFoldersOf } from "../modules/file/atoms/list-browsable-folders.ts"
import { gitStatusOf } from "../modules/file/atoms/git-status.ts"
import { changesOf } from "../modules/file/atoms/list-changes.ts"
import { committedBasesOf } from "../modules/file/atoms/committed-base.ts"
import { committedChangesOf } from "../modules/file/atoms/list-committed-changes.ts"
import { discardChangesAtom } from "../modules/file/atoms/discard-changes.ts"
import { discardFailure } from "../modules/file/rules/discard-failure.ts"
import { changeListingFailure } from "../modules/file/rules/change-listing.ts"
import { listFilesKey, listFilesOf } from "../modules/file/atoms/list-files.ts"
import { listOutsideFolderOf } from "../modules/file/atoms/list-outside-folder.ts"
import { folderChangesOf } from "../modules/file/atoms/watch-folder.ts"
import { shownLinesOf } from "../modules/file/atoms/shown-lines.ts"
import { useTextSearch } from "../modules/file/hooks/use-text-search.ts"
import {
  fileListingFailure,
  folderListingFailure,
  outsideListingFailure,
  browsableFoldersFailure,
  gitStatusFailure,
} from "../modules/file/rules/folder-listing.ts"
import { copyEntryAtom } from "../modules/file/atoms/copy-entry.ts"
import { createFileAtom } from "../modules/file/atoms/create-file.ts"
import { createFolderAtom } from "../modules/file/atoms/create-folder.ts"
import { moveEntryAtom } from "../modules/file/atoms/move-entry.ts"
import { entryFailure } from "../modules/file/rules/entry-failure.ts"
import { fileName } from "../modules/file/rules/file-name.ts"
import {
  desktopPlatform,
  moveToTrash,
  showInFolder,
} from "../modules/file/adapters/show-in-folder.ts"
import {
  absoluteFilePath,
  showInFolderLabel,
  trashName,
} from "../modules/file/rules/show-in-folder.ts"
import { subViewsOf } from "../modules/tab/atoms/list-sub-views.ts"
import { writeErrorAtom } from "../modules/log/atoms/write-error.ts"
import { errorReport } from "../modules/log/rules/error-report.ts"
import { runOpenView } from "../modules/view/atoms/open-view.ts"
import {
  openDiffFailure,
  openFileFailure,
  openViewFailure,
} from "../modules/tab/rules/sub-view-failure.ts"
import {
  pendingApprovalOf,
  pendingQuestionOf,
} from "../modules/transcript/atoms/get-pending-items.ts"
import { usageOf } from "../modules/transcript/atoms/get-usage.ts"
import { settingsWithPluginsAtom } from "../modules/setting/atoms/settings.ts"
import { contractSession } from "../modules/session/rules/plugin-session.ts"
import { hostComponents } from "./host-components.ts"
import { folderToRevealAtom } from "../modules/file/atoms/folder-to-reveal.ts"
import { showSidebarTab } from "./sidebar.ts"
import { activatePlugin, type UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { reportPluginActivity, reportSettled } from "../modules/plugin/adapters/desktop-plugin.ts"
import { useBuiltinPlugins } from "../modules/plugin/hooks/use-builtin-plugins.ts"
import { importPluginBundle, type ImportBundle } from "../modules/plugin/adapters/plugin-bundle.ts"
import { useUserPlugins } from "../modules/plugin/hooks/use-user-plugins.ts"
import { usePluginStyles } from "../modules/plugin/hooks/use-plugin-styles.ts"
import { useReportUndeclaredSlots } from "../modules/plugin/hooks/use-report-undeclared-slots.ts"
import { useKeyboardHandler } from "../modules/keybinding/hooks/use-keyboard-handler.ts"
import { terminalsOf } from "../modules/terminal/atoms/watch-terminals.ts"
import { DEFAULT_TERMINAL_SIZE } from "../modules/terminal/rules/terminal-emulator.ts"
import { openTerminalAtom } from "../modules/terminal/atoms/open-terminal.ts"
import { restartTerminalAtom } from "../modules/terminal/atoms/restart-terminal.ts"
import { renameTerminalAtom } from "../modules/terminal/atoms/rename-terminal.ts"
import { closeTerminalAtom } from "../modules/terminal/atoms/close-terminal.ts"
import { useMiniAppRun } from "../modules/mini-app/hooks/use-mini-app-run.ts"
import {
  closeMiniAppWindow,
  openMiniAppWindow,
} from "../modules/mini-app/adapters/mini-app-windows.ts"
import { miniAppOutputOf } from "../modules/mini-app/atoms/mini-app-output.ts"
import { restartMiniAppAtom } from "../modules/mini-app/atoms/restart-mini-app.ts"
import { startMiniAppAtom } from "../modules/mini-app/atoms/start-mini-app.ts"
import { startMiniAppEditAtom } from "../modules/mini-app/atoms/start-mini-app-edit.ts"
import { stopMiniAppAtom } from "../modules/mini-app/atoms/stop-mini-app.ts"
import { trustMiniAppAtom } from "../modules/mini-app/atoms/trust-mini-app.ts"
import { trustProjectFullyAtom } from "../modules/mini-app/atoms/trust-project-fully.ts"
import { miniAppsOf } from "../modules/mini-app/atoms/watch-mini-apps.ts"
import {
  startMiniAppEditFailure,
  startMiniAppFailure,
  stopMiniAppFailure,
  trustMiniAppFailure,
  trustProjectFullyFailure,
} from "../modules/mini-app/rules/failure-message.ts"
import { runKey } from "../modules/mini-app/rules/run-key.ts"
import {
  closeTerminalFailure,
  openTerminalFailure,
  renameTerminalFailure,
  restartTerminalFailure,
} from "../modules/terminal/rules/failure-message.ts"
import { taskOf } from "../modules/transcript/atoms/background-tasks.ts"
import { readToolCallOf } from "../modules/transcript/atoms/read-tool-call.ts"
import { toolCallFailure } from "../modules/transcript/rules/tool-call-failure.ts"
import { useTaskOutput } from "../modules/transcript/hooks/use-task-output.ts"
import { useKeepWebPage } from "../modules/web-page/hooks/use-keep-web-page.ts"
import { selectProjectAtom } from "../modules/project/atoms/select-project.ts"
import { setProjectIconAtom } from "../modules/project/atoms/set-project-icon.ts"
import { waitingCountsAtom } from "../modules/project/atoms/waiting-counts.ts"
import { useOpenFolder } from "../modules/project/hooks/use-open-folder.ts"
import { useRequestCloseProject } from "../modules/project/hooks/use-request-close-project.ts"
import { projectIconFailure } from "../modules/project/rules/failure-message.ts"
import { archivedViewOpenAtom } from "../modules/session/atoms/archived-view.ts"
import { updateStateAtom } from "../modules/update/atoms/update-state.ts"
import { useRequestCloseTab } from "../modules/tab/hooks/use-request-close-tab.ts"
import { openPageAtom } from "../modules/tab/atoms/open-page.ts"
import { tabKey } from "@ivin/contracts/tab"
import { useContributions } from "./slot-renderer.tsx"
import { useSidebarPanel } from "./use-sidebar-panel.ts"

const NO_PROJECT = ""
const NO_CHANGES: ReadonlyArray<GitStatusEntry> = []

const LOADING = { kind: "loading" } as const satisfies ChangeListing

const useProjectPath = () => useAtomValue(selectedProjectAtom)?.path ?? NO_PROJECT

// A watch feed never succeeds, so a failure that is waiting again means it is running.
const hasFailed = (status: AsyncResult.AsyncResult<unknown, unknown> | undefined) =>
  status !== undefined && AsyncResult.isFailure(status) && !status.waiting

const useSessionListStatus = (): ReturnType<UiHost["useSessionListStatus"]> => {
  const path = useProjectPath()
  const loaded = useAtomValue(tabsOf(path).loaded)
  const tabsFailed = hasFailed(useAtomValue(tabsOf(path).status))
  const sessionsFailed = hasFailed(useAtomValue(sessionsOf(path).status))
  // A stopped server is reported by the window; the feeds start again with its new client.
  const serverRunning = useAtomValue(serverStateAtom).kind === "running"
  const retryTabs = useAtomRefresh(tabsOf(path).status)
  const retrySessions = useAtomRefresh(sessionsOf(path).status)
  return {
    loaded,
    failed: serverRunning && (tabsFailed || sessionsFailed),
    retry: () => {
      if (tabsFailed) retryTabs()
      if (sessionsFailed) retrySessions()
    },
  }
}

const useOpenView = (): ReturnType<UiHost["useOpenView"]> => {
  const registry = useContext(RegistryContext)
  return useCallback(
    (sessionId, view, params, options) =>
      runOpenView(registry, { sessionId, view, params, placement: options?.placement }, (error) =>
        openViewFailure(error, view),
      ),
    [registry],
  )
}

const useSubViewOnScreen = (sessionId: string) => {
  const workingFolder = useWorkingFolderOf(sessionId)
  const { selected, sessionTabSelected } = useAtomValue(subViewsOf(sessionId, workingFolder).value)
  return sessionTabSelected ? null : selected
}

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

let lastShownLines = 0

const useOpenSession = (sessionId: string) => useAtomValue(openSessionOf(sessionId))

const useWorkingFolderOf = (sessionId: string) => useOpenSession(sessionId)?.workingFolder ?? ""

// The session may belong to another project than the one on screen, from the Working panel.
const useSessionProjectPath = (sessionId: string) =>
  useOpenSession(sessionId)?.projectPath ?? NO_PROJECT

// Runs a desktop action on an entry of the session's working folder; its own message goes to the log.
const useDesktopEntry = () => {
  const registry = useContext(RegistryContext)
  const writeError = useAtomSet(writeErrorAtom)
  if (desktopPlatform() === undefined) return null
  return async (
    sessionId: string,
    path: string,
    folder: string | undefined,
    action: string,
    run: (absolutePath: string) => Promise<string | null>,
    failure: ActionFailure,
  ): Promise<ActionFailure | undefined> => {
    const root = folder ?? registry.get(openSessionOf(sessionId))?.workingFolder
    if (root === undefined) return failure
    const problem = await run(absoluteFilePath(root, path))
    if (problem === null) return undefined
    writeError(errorReport(action, new Error(problem)))
    return failure
  }
}

const failureOf = <A,>(
  exit: Exit.Exit<A, unknown>,
  describe: (error: unknown) => ActionFailure,
): ActionFailure | undefined =>
  Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)
    ? undefined
    : describe(Cause.squash(exit.cause))

const host: UiHost = {
  useSessions: () => useAtomValue(openSessionsAtom),
  useProjects: () => useAtomValue(projectsAtom.value),
  useSelectedSessionId: () => useAtomValue(selectedSessionIdAtom),
  useSession: useOpenSession,
  useTabs: () => useAtomValue(tabsOf(useProjectPath()).apiTabs),
  useSessionListStatus,
  useOpenTab: () => {
    const openTab = useAtomSet(openTabAtom)
    return (sessionId) => openTab({ sessionId })
  },
  useMoveTab: () => {
    const move = useMoveTab(useProjectPath())
    return (tab, target, placement) => move(apiTabKey(tab), apiTabKey(target), placement)
  },
  useDragReorder,
  usePendingApproval: (sessionId) => useAtomValue(pendingApprovalOf(sessionId)),
  usePendingQuestion: (sessionId) => useAtomValue(pendingQuestionOf(sessionId)),
  useUsage: (sessionId) => {
    const result = useAtomValue(usageOf(sessionId))
    return AsyncResult.isSuccess(result) ? result.value : null
  },
  useAnnotations: (sessionId, kind) => {
    const annotations = useAtomValue(sessionAnnotationsOf(sessionId).items)
    return useMemo(() => annotations.filter((a) => a.kind === kind), [annotations, kind])
  },
  useRemoveAnnotation: () => {
    const remove = useAtomSet(removeAnnotationAtom, { mode: "promiseExit" })
    return async (id) => {
      const exit = await remove({ id })
      return Exit.isFailure(exit) ? removeAnnotationFailure(Cause.squash(exit.cause)) : undefined
    }
  },
  useRunServerCommand: () => {
    const registry = useContext(RegistryContext)
    return async (command, args = null) => {
      const exit = await runServerCommand(registry, command, args)
      return Exit.isSuccess(exit)
        ? { value: exit.value as never }
        : { failure: commandFailureMessage(Cause.squash(exit.cause), command) }
    }
  },
  useAnswerApproval: (sessionId) => {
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
  },
  useAnswerQuestion: (sessionId) => {
    const projectPath = useSessionProjectPath(sessionId)
    const answer = useAtomSet(answerQuestionAtom, { mode: "promiseExit" })
    return async ({ requestId, answers }) => {
      const exit = await answer({ projectPath, sessionId, requestId, answers })
      return Exit.isFailure(exit) ? answerQuestionFailure(Cause.squash(exit.cause)) : undefined
    }
  },
  useSessionActions: (session) => useSessionActions(contractSession(session)),
  useAllSessionsActions: (sessions) => useAllSessionsActions(sessions.map(contractSession)),
  useRenameSession: (session) => {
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
  },
  useSessionLocation: (session) => useSessionLocation(contractSession(session)),
  useDraft: (sessionId) => useAtom(draftOf(sessionId)),
  useSendMessage: (sessionId) => {
    const session = useOpenSession(sessionId)
    const choice = useAtomValue(workingFolderChoiceOf(sessionId))
    const sendMessage = useAtomSet(sendMessageAtom)
    const failure = useAtomValue(sendFailureOf(sessionId))
    const send = (draft: Draft) => {
      const workingFolder = session !== undefined && !session.started ? choice : undefined
      sendMessage({
        projectPath: session?.projectPath ?? NO_PROJECT,
        sessionId,
        draft,
        ...(workingFolder && { workingFolder }),
      })
    }
    return {
      send,
      failure: failure && {
        message: failure.text,
        ...(failure.retryable && { onRetry: () => send(failure.draft) }),
      },
    }
  },
  useFirstMessageFailure: (sessionId) => {
    const failure = useOpenSession(sessionId)?.firstMessageFailure ?? null
    return failure && { message: failure.message, text: sendMessageFailure(failure.error).text }
  },
  useRecallMessage: (sessionId) => {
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
  },
  useTakeUnreadMessages: (sessionId) => {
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
  },
  useInterruptSession: (sessionId) => {
    const projectPath = useSessionProjectPath(sessionId)
    const interrupt = useAtomSet(interruptSessionAtom)
    return () => interrupt({ projectPath, sessionId })
  },
  useSendNow: (sessionId) => {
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
  },
  useWithdrawMessage: (sessionId) => {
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
  },
  useOfferedRunOptions: (sessionId) => {
    const harness = useOpenSession(sessionId)?.harness
    // Any harness while the session loads: the hook must read an atom on every render.
    const offered = AsyncResult.getOrElse(
      useAtomValue(runOptionsOf(harness ?? "claude")),
      () => null,
    )
    return harness === undefined ? null : offered
  },
  useHarnesses: () => {
    const list = AsyncResult.getOrElse(useAtomValue(listHarnessesAtom), () => null)
    return useMemo(
      () =>
        (list?.harnesses ?? []).map((check) => ({
          harness: check.id,
          installed: isInstalled(check),
        })),
      [list],
    )
  },
  useSetHarness: (sessionId) => {
    const projectPath = useSessionProjectPath(sessionId)
    const set = useAtomSet(setHarnessAtom, { mode: "promiseExit" })
    return async (harness) =>
      failureOf(await set({ projectPath, sessionId, harness }), setHarnessFailure)
  },
  useSetRunOptions: (sessionId) => {
    const projectPath = useSessionProjectPath(sessionId)
    const set = useAtomSet(setRunOptionsAtom, { mode: "promiseExit" })
    return async (options) =>
      failureOf(await set({ projectPath, sessionId, options }), (error) =>
        setRunOptionsFailure(error, options),
      )
  },
  useCommandHandler,
  useKeyHint,
  useRunCommand: () => {
    const registry = useContext(RegistryContext)
    return useCallback((commandId: string) => runCommand(registry, commandId), [registry])
  },
  useListFolder: () => {
    const registry = useContext(RegistryContext)
    return useCallback(
      async (sessionId, path, folder) => {
        const atom = listFolderOf(folderKey(sessionId, path, folder))
        registry.set(atom, { sessionId, path, ...(folder !== undefined && { folder }) })
        const exit = await Effect.runPromiseExit(
          AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }),
        )
        return Exit.isSuccess(exit)
          ? { kind: "listed", entries: exit.value }
          : folderListingFailure(Cause.squash(exit.cause), path)
      },
      [registry],
    )
  },
  useOpenView,
  useOpenFile: () => {
    const registry = useContext(RegistryContext)
    return useCallback(
      (sessionId, path, match, folder) => {
        const shownIn =
          folder ??
          registry.get(openSessionsAtom).find((session) => session.id === sessionId)?.workingFolder
        if (match !== undefined && shownIn !== undefined)
          registry.set(shownLinesOf(sessionId, shownIn, path), {
            start: match.line,
            end: match.line,
            match: { start: match.start, end: match.end },
            request: ++lastShownLines,
          })
        return runOpenView(
          registry,
          {
            sessionId,
            view: "files/file",
            params: { path, ...(folder !== undefined && { folder }) },
          },
          (error) => openFileFailure(error, path),
        )
      },
      [registry],
    )
  },
  useJumpToItem: () => {
    const jump = useJumpToItem()
    return useCallback(
      (sessionId, itemId, options) => jump(sessionId, itemId, undefined, options?.light),
      [jump],
    )
  },
  useCreateEntry: () => {
    const createFile = useAtomSet(createFileAtom, { mode: "promiseExit" })
    const createFolder = useAtomSet(createFolderAtom, { mode: "promiseExit" })
    return async (sessionId, path, kind, folder) =>
      failureOf(
        await (kind === "file" ? createFile : createFolder)({
          sessionId,
          path,
          ...(folder !== undefined && { folder }),
        }),
        (error) => entryFailure(error, { kind: "create", path, entry: kind }),
      )
  },
  useMoveEntry: () => {
    const move = useAtomSet(moveEntryAtom, { mode: "promiseExit" })
    return async (sessionId, from, to, folder) =>
      failureOf(
        await move({ sessionId, from, to, ...(folder !== undefined && { folder }) }),
        (error) => entryFailure(error, { kind: "move", from, to }),
      )
  },
  useCopyEntry: () => {
    const copy = useAtomSet(copyEntryAtom, { mode: "promiseExit" })
    return async (sessionId, from, to, folder) =>
      failureOf(
        await copy({ sessionId, from, to, ...(folder !== undefined && { folder }) }),
        (error) => entryFailure(error, { kind: "copy", from, to }),
      )
  },
  useTrashEntry: () => {
    const onDesktop = useDesktopEntry()
    const platform = desktopPlatform()
    if (onDesktop === null || platform === undefined) return null
    return (sessionId, path, folder) =>
      onDesktop(sessionId, path, folder, "Move to trash", moveToTrash, {
        text: `Couldn't move “${fileName(path)}” to ${trashName(platform)}. Check that it still exists and that you may delete it, then retry.`,
        retryable: true,
      })
  },
  useRevealEntry: () => {
    const onDesktop = useDesktopEntry()
    const platform = desktopPlatform()
    if (onDesktop === null || platform === undefined) return null
    const label = showInFolderLabel(platform)
    return {
      label,
      reveal: (sessionId, path, folder) =>
        onDesktop(sessionId, path, folder, label, showInFolder, {
          text: `“${fileName(path)}” could not be shown: it no longer exists.`,
          retryable: false,
        }),
    }
  },
  useListFiles: () => {
    const registry = useContext(RegistryContext)
    return useCallback(
      async (sessionId, folder) => {
        const atom = listFilesOf(listFilesKey(sessionId, folder))
        registry.set(atom, { sessionId, ...(folder !== undefined && { folder }) })
        const exit = await Effect.runPromiseExit(
          AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }),
        )
        return Exit.isSuccess(exit)
          ? { kind: "listed", ...exit.value }
          : fileListingFailure(Cause.squash(exit.cause))
      },
      [registry],
    )
  },
  useListOutsideFolder: () => {
    const registry = useContext(RegistryContext)
    return useCallback(
      async (sessionId, path) => {
        const atom = listOutsideFolderOf(folderKey(sessionId, path))
        registry.set(atom, { sessionId, path })
        const exit = await Effect.runPromiseExit(
          AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }),
        )
        return Exit.isSuccess(exit)
          ? { kind: "listed", ...exit.value }
          : outsideListingFailure(Cause.squash(exit.cause), path)
      },
      [registry],
    )
  },
  useTextSearch,
  useFolderChanges: (sessionId, onChange, folder) => {
    const registry = useContext(RegistryContext)
    const workingFolder = useWorkingFolderOf(sessionId)
    const watched = folder ?? workingFolder
    const changed = useEffectEvent((paths: ReadonlyArray<string>) => onChange(paths))
    useEffect(
      () =>
        registry.subscribe(folderChangesOf(sessionId, watched), (result) => {
          if (AsyncResult.isSuccess(result)) changed(result.value.paths)
        }),
      [registry, sessionId, watched],
    )
  },
  useAgentCommands: (sessionId) => {
    const session = useOpenSession(sessionId)
    const atom = agentCommandsOf(sessionId)
    const result = useAtomValue(atom)
    const refresh = useAtomRefresh(atom)
    return { listing: agentCommandListing(result, session?.harness), refresh }
  },
  useGitStatus: (sessionId, folder) => {
    const workingFolder = useWorkingFolderOf(sessionId)
    const atom = gitStatusOf(sessionId, folder ?? workingFolder)
    const result = useAtomValue(atom)
    const retry = useAtomRefresh(atom)
    return {
      entries: AsyncResult.isSuccess(result) ? result.value : NO_CHANGES,
      failure: AsyncResult.isFailure(result) ? gitStatusFailure(Cause.squash(result.cause)) : null,
      retry,
    }
  },
  useFileOnScreen: (sessionId, folder) => {
    const workingFolder = useWorkingFolderOf(sessionId)
    const selected = useSubViewOnScreen(sessionId)
    const path = selected?.params["path"]
    const shownFolder = selected?.params["folder"]
    const shownIn = typeof shownFolder === "string" ? shownFolder : workingFolder
    return selected?.view === "files/file" &&
      typeof path === "string" &&
      shownIn === (folder ?? workingFolder)
      ? path
      : null
  },
  useBrowsableFolders: (sessionId) => {
    const atom = browsableFoldersOf(sessionId)
    const result = useAtomValue(atom)
    const retry = useAtomRefresh(atom)
    return {
      folders: AsyncResult.isSuccess(result) ? result.value : null,
      failure: AsyncResult.isFailure(result)
        ? browsableFoldersFailure(Cause.squash(result.cause))
        : null,
      retry,
    }
  },
  useFolderToReveal: (sessionId) => {
    const folder = useAtomValue(folderToRevealAtom)
    return folder?.sessionId === sessionId ? folder : null
  },
  useChanges: (sessionId, kind) => {
    const workingFolder = useWorkingFolderOf(sessionId)
    const bases = useAtomValue(committedBasesOf(sessionId))
    const atom = (
      kind === "committed"
        ? committedChangesOf(sessionId, workingFolder, bases)
        : changesOf(sessionId, workingFolder)
    ) as Atom.Atom<AsyncResult.AsyncResult<CommittedChangeListing, unknown>>
    const result = useAtomValue(atom)
    const retry = useAtomRefresh(atom)
    const read = AsyncResult.isSuccess(result)
      ? result.value
      : AsyncResult.isFailure(result)
        ? changeListingFailure(Cause.squash(result.cause))
        : LOADING
    // A new base keeps the last listing on screen until its own arrives, so no view unmounts.
    const last = useRef<{ readonly key: string; readonly listing: CommittedChangeListing } | null>(
      null,
    )
    const key = `${sessionId}\n${workingFolder}\n${kind}`
    if (read.kind !== "loading") last.current = { key, listing: read }
    const listing =
      read.kind === "loading" && last.current?.key === key ? last.current.listing : read
    const setBases = useAtomSet(committedBasesOf(sessionId))
    const repositories =
      kind === "committed" && listing.kind === "listed" && "repositories" in listing
        ? listing.repositories
        : undefined
    useEffect(() => {
      // A base picked before the folder listed its repositories becomes each one's own pick.
      if (repositories === undefined || bases[""] === undefined) return
      const { "": all, ...own } = bases
      setBases({ ...Object.fromEntries(repositories.map(({ name }) => [name, all])), ...own })
    }, [repositories, bases, setBases])
    return { listing, retry } as never
  },
  useOpenDiff: () => {
    const registry = useContext(RegistryContext)
    return useCallback(
      (sessionId, path, kind) =>
        runOpenView(
          registry,
          { sessionId, view: "changes/diff", params: { path, kind } },
          (error) => openDiffFailure(error, path),
        ),
      [registry],
    )
  },
  useDiffOnScreen: (sessionId) => {
    const selected = useSubViewOnScreen(sessionId)
    const { path, kind } = selected?.params ?? {}
    return selected?.view === "changes/diff" &&
      typeof path === "string" &&
      (kind === "working" || kind === "committed")
      ? { path, kind }
      : null
  },
  useReadToolCall: () => {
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
  },
  useTask: (sessionId, taskId) => useAtomValue(taskOf(sessionId)(taskId)),
  useTranscriptItems: (sessionId, itemIds) => useAtomValue(transcriptItemsOf(sessionId, itemIds)),
  useTaskOutput,
  useSettings: () => useAtomValue(settingsWithPluginsAtom),
  useDiscardChanges: () => {
    const discard = useAtomSet(discardChangesAtom, { mode: "promiseExit" })
    return async (sessionId, paths) => {
      const exit = await discard({ sessionId, paths })
      return Exit.isFailure(exit) ? discardFailure(Cause.squash(exit.cause), paths) : undefined
    }
  },
  useTerminals: (sessionId) => useAtomValue(terminalsOf(sessionId).items),
  useTerminal: (sessionId, terminalId) => useAtomValue(terminalsOf(sessionId).item(terminalId)),
  useOpenTerminal: () => {
    const open = useAtomSet(openTerminalAtom, { mode: "promiseExit" })
    return async (sessionId, folder) => {
      const exit = await open({
        sessionId,
        ...(folder !== undefined && folder !== "" && { folder }),
        ...DEFAULT_TERMINAL_SIZE,
      })
      return Exit.isSuccess(exit)
        ? { terminal: exit.value }
        : { failure: openTerminalFailure(Cause.squash(exit.cause)) }
    }
  },
  useRestartTerminal: () => {
    const restart = useAtomSet(restartTerminalAtom, { mode: "promiseExit" })
    return async (terminalId, size = DEFAULT_TERMINAL_SIZE) =>
      failureOf(await restart({ terminalId, ...size }), restartTerminalFailure)
  },
  useRenameTerminal: () => {
    const rename = useAtomSet(renameTerminalAtom, { mode: "promiseExit" })
    return async (terminalId, title) =>
      failureOf(await rename({ terminalId, title }), renameTerminalFailure)
  },
  useCloseTerminal: () => {
    const close = useAtomSet(closeTerminalAtom, { mode: "promiseExit" })
    return async (terminalId) => failureOf(await close({ terminalId }), () => closeTerminalFailure)
  },
  useMiniApps: (projectPath) => {
    const result = useAtomValue(miniAppsOf(projectPath))
    return AsyncResult.isSuccess(result) ? result.value : undefined
  },
  useMiniAppRun,
  useMiniAppOutput: (appId, folder, projectPath) => {
    const result = useAtomValue(miniAppOutputOf(runKey(appId, folder, projectPath)))
    return AsyncResult.isSuccess(result) ? result.value : ""
  },
  useStartMiniApp: () => {
    const start = useAtomSet(startMiniAppAtom, { mode: "promiseExit" })
    return async (appId, folder, projectPath) =>
      failureOf(
        await start({
          appId,
          ...(folder !== undefined && { folder }),
          ...(projectPath !== undefined && { projectPath }),
        }),
        startMiniAppFailure,
      )
  },
  useStopMiniApp: () => {
    const stop = useAtomSet(stopMiniAppAtom, { mode: "promiseExit" })
    return async (appId, folder, projectPath) =>
      failureOf(
        await stop({
          appId,
          ...(folder !== undefined && { folder }),
          ...(projectPath !== undefined && { projectPath }),
        }),
        stopMiniAppFailure,
      )
  },
  useRestartMiniApp: () => {
    const restart = useAtomSet(restartMiniAppAtom, { mode: "promiseExit" })
    return async (appId, folder, projectPath) =>
      failureOf(
        await restart({
          appId,
          ...(folder !== undefined && { folder }),
          ...(projectPath !== undefined && { projectPath }),
        }),
        startMiniAppFailure,
      )
  },
  useTrustMiniApp: () => {
    const trust = useAtomSet(trustMiniAppAtom, { mode: "promiseExit" })
    return async (appId, hash) => failureOf(await trust({ appId, hash }), trustMiniAppFailure)
  },
  useTrustProjectFully: () => {
    const trust = useAtomSet(trustProjectFullyAtom, { mode: "promiseExit" })
    return async (projectPath) =>
      failureOf(await trust(projectPath), () => trustProjectFullyFailure)
  },
  useStartMiniAppEdit: () => {
    const startEdit = useAtomSet(startMiniAppEditAtom, { mode: "promiseExit" })
    return async (appId, sessionId) =>
      failureOf(await startEdit({ appId, sessionId }), startMiniAppEditFailure)
  },
  useOpenMiniAppWindow: () => openMiniAppWindow,
  useCloseMiniAppWindow: () => closeMiniAppWindow,
  useKeepWebPage,
  useContributions,
  useSelectProject: () => {
    const select = useAtomSet(selectProjectAtom)
    return useCallback((projectPath: string) => select(projectPath), [select])
  },
  useOpenFolder: () => useOpenFolder().openFolder,
  useCloseProject: () => {
    const registry = useContext(RegistryContext)
    const requestClose = useRequestCloseProject()
    return useCallback(
      (projectPath: string) => {
        const project = registry
          .get(projectsAtom.value)
          .projects.find((each) => each.path === projectPath)
        if (project !== undefined) requestClose(project)
      },
      [registry, requestClose],
    )
  },
  useSetProjectIcon: () => {
    const setIcon = useAtomSet(setProjectIconAtom, { mode: "promiseExit" })
    return async (path, change) =>
      failureOf(await setIcon({ path, change }), (error) => ({
        text: projectIconFailure(error),
        retryable: false,
      }))
  },
  useWaitingCounts: () => useAtomValue(waitingCountsAtom),
  useSidebarPanel,
  useShowArchivedSessions: () => {
    const registry = useContext(RegistryContext)
    return useCallback(() => runCommand(registry, "session.showArchived"), [registry])
  },
  useArchivedSessionsShown: () => useAtomValue(archivedViewOpenAtom),
  useAvailableUpdate: () => {
    const state = useAtomValue(updateStateAtom)
    return state?.kind === "downloading" || state?.kind === "ready"
      ? { version: state.version, ready: state.kind === "ready" }
      : null
  },
  useCloseTab: () => {
    const registry = useContext(RegistryContext)
    const requestClose = useRequestCloseTab()
    return useCallback(
      (tab) => {
        const { tabs } = registry.get(tabsOf(tab.projectPath).value)
        const found = tabs.find((each) => tabKey(each) === apiTabKey(tab))
        if (found !== undefined) void requestClose(found)
      },
      [registry, requestClose],
    )
  },
  useSelectPageTab: () => {
    const openPage = useAtomSet(openPageAtom)
    return useCallback(
      (tab) =>
        openPage({ projectPath: tab.projectPath, page: { view: tab.view, params: tab.params } }),
      [openPage],
    )
  },
  components: hostComponents,
}

// Only a plugin the user can disable is reported: a freeze never turns off a built-in plugin.
const activateReported = (reported: boolean, ...args: Parameters<typeof activatePlugin>) => {
  if (!reported) return activatePlugin(...args)
  const id = args[1].manifest.id
  reportPluginActivity(id, "activating")
  try {
    return activatePlugin(...args)
  } finally {
    reportPluginActivity(id, "activated")
  }
}

// A freeze keeps this timer from firing, so a launch whose plugins hang never counts as settled.
const SETTLE_AFTER_MS = 3000

export function PluginsProvider({
  plugins: given,
  importBundle = importPluginBundle,
  fallback = null,
  settleAfterMs = SETTLE_AFTER_MS,
  children,
}: {
  // The built-in plugins, when the window holds them itself rather than importing those the server lists.
  plugins?: ReadonlyArray<UiPluginEntry>
  importBundle?: ImportBundle
  // Shown until the built-in plugins are active, as when the server cannot start.
  fallback?: ReactNode
  settleAfterMs?: number
  children: ReactNode
}) {
  const registry = useContext(RegistryContext)
  useKeyboardHandler()
  const builtins = useBuiltinPlugins(importBundle, given === undefined)
  const plugins = given ?? builtins.plugins
  const userPlugins = useUserPlugins(importBundle)
  // A user plugin replaces the built-in plugin with its id.
  const all = useMemo(() => {
    const userIds = new Set(userPlugins.plugins.map((plugin) => plugin.manifest.id))
    return [...plugins.filter((plugin) => !userIds.has(plugin.manifest.id)), ...userPlugins.plugins]
  }, [plugins, userPlugins.plugins])
  const { dropFailedPlugin } = userPlugins
  const deactivations = useRef(new Map<UiPluginEntry, () => void>())
  // Children wait for activation so a virtual list never measures rows that have no contributions yet.
  const [active, setActive] = useState(false)
  useEffect(() => {
    const current = deactivations.current
    for (const [plugin, deactivate] of current) {
      if (all.includes(plugin)) continue
      deactivate()
      current.delete(plugin)
    }
    for (const plugin of all) {
      if (current.has(plugin)) continue
      const showPanel = (tab: string) => showSidebarTab(registry, tab, { focus: true })
      let failed = false
      const onFailure = userPlugins.plugins.includes(plugin)
        ? (error: unknown) => {
            failed = true
            dropFailedPlugin(plugin, error)
            // Back in the same pass, so the replaced built-in plugin never leaves the screen.
            const builtIn = plugins.find((p) => p.manifest.id === plugin.manifest.id)
            if (builtIn !== undefined && !current.has(builtIn))
              current.set(builtIn, activateReported(false, registry, builtIn, showPanel))
          }
        : undefined
      const deactivate = activateReported(
        userPlugins.plugins.includes(plugin),
        registry,
        plugin,
        showPanel,
        onFailure,
      )
      // Deactivating a failed plugin would remove its replaced built-in plugin's contributions, which share its id.
      if (!failed) current.set(plugin, deactivate)
    }
    if (builtins.ready) setActive(true)
  }, [registry, all, plugins, userPlugins.plugins, dropFailedPlugin, builtins.ready])
  // The server streams user plugins with no end marker, so the window is settled once the plugins have stayed quiet for a while.
  useEffect(() => {
    if (!active) return
    const timer = setTimeout(reportSettled, settleAfterMs)
    return () => clearTimeout(timer)
  }, [active, all, settleAfterMs])
  useEffect(
    () => () => {
      deactivations.current.forEach((deactivate) => deactivate())
      deactivations.current.clear()
      setActive(false)
    },
    [registry],
  )
  return (
    <>
      <PluginEffects plugins={all} />
      {active ? <UiHostProvider host={host}>{children}</UiHostProvider> : fallback}
    </>
  )
}

// Apart from the provider, so a plugin's contributions and stylesheet do not re-render the whole window.
function PluginEffects({ plugins }: { plugins: ReadonlyArray<UiPluginEntry> }) {
  usePluginStyles()
  useReportUndeclaredSlots(useMemo(() => plugins.map((plugin) => plugin.manifest.id), [plugins]))
  return null
}
