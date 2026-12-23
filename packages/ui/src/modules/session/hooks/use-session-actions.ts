import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { Session } from "@ivin/contracts/session"
import type { MenuItem } from "@ivin/plugin-api/ui"
import { useCallback, useContext, useEffect } from "react"
import { unsavedPathsOf } from "../../file/atoms/file-edit.ts"
import { notifyCommandFailure } from "../../command/atoms/run-command.ts"
import { CommandFailure } from "../../command/rules/command-failure.ts"
import { copyText } from "../../../shared/adapters/clipboard.ts"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { archiveSessionAtom } from "../atoms/archive-session.ts"
import { sessionsOf } from "../atoms/list-sessions.ts"
import { useStartSession } from "./use-start-session.ts"
import { HARNESSES } from "../rules/harnesses.ts"
import {
  sessionActionFailureOf,
  sessionActionFailureShownBy,
} from "../atoms/session-action-failure.ts"
import { sessionConfirmationAtom } from "../atoms/session-confirmation.ts"
import type { ConfirmedAction } from "../rules/session-action-failure.ts"
import { needsConfirmation, type ActionOnAll } from "../rules/session-confirmation.ts"

const copy = (text: string) =>
  copyText(text).catch(() => notify({ message: "The ID could not be copied to the clipboard." }))

// `onSettled` runs once the action has, after the confirmation when one is asked.
export function useRequestSessionAction() {
  const confirm = useAtomSet(sessionConfirmationAtom)
  const archive = useAtomSet(archiveSessionAtom, { mode: "promiseExit" })
  const registry = useContext(RegistryContext)
  return useCallback(
    async (action: ConfirmedAction, session: Session, onSettled?: () => void): Promise<void> => {
      const unsaved = registry.get(unsavedPathsOf(session.id))
      const confirmation = { action, session, unsaved }
      if (needsConfirmation(confirmation)) {
        confirm(onSettled === undefined ? confirmation : { ...confirmation, onSettled })
        return
      }
      await archive({ projectPath: session.projectPath, sessionId: session.id })
      onSettled?.()
    },
    [registry, confirm, archive],
  )
}

// For callers that do not draw the failure: it shows as a notification when nothing else shows it.
function useRequestNotifyingFailure() {
  const registry = useContext(RegistryContext)
  const request = useRequestSessionAction()
  return useCallback(
    function attempt(action: ConfirmedAction, session: Session): Promise<void> {
      const notifyUnshown = () => {
        const failure = registry.get(sessionActionFailureOf(session.id))
        if (failure === null || registry.get(sessionActionFailureShownBy(session.id)) > 0) return
        // Read again: its status decides whether the retry asks first.
        const retry = () => {
          const current = registry.get(sessionsOf(session.projectPath).item(session.id))
          if (current !== undefined) void attempt(action, current)
        }
        notifyCommandFailure(new CommandFailure(failure, retry))
      }
      return request(action, session, notifyUnshown)
    },
    [registry, request],
  )
}

export function useArchiveFromKey(session: Session | undefined) {
  const request = useRequestNotifyingFailure()
  return useCallback(async (): Promise<void> => {
    if (session !== undefined) await request("archive", session)
  }, [request, session])
}

// No items while the session is not loaded.
// `showsFailure` is false for a caller that does not draw the failure.
export function useSessionActions(
  session: Session | undefined,
  showsFailure = true,
): {
  readonly items: ReadonlyArray<MenuItem>
  readonly failure: string | null
} {
  const registry = useContext(RegistryContext)
  const request = useRequestNotifyingFailure()
  const startSession = useStartSession()
  const failure = useAtomValue(sessionActionFailureOf(session?.id ?? ""))
  const sessionId = session?.id
  useEffect(() => {
    if (sessionId === undefined || !showsFailure) return
    const shownBy = sessionActionFailureShownBy(sessionId)
    registry.set(shownBy, registry.get(shownBy) + 1)
    return () => registry.set(shownBy, registry.get(shownBy) - 1)
  }, [registry, sessionId, showsFailure])
  if (session === undefined) return { items: [], failure: null }
  const providerSessionId = session.providerSessionId
  const copyProviderId: ReadonlyArray<MenuItem> =
    providerSessionId === null
      ? []
      : [
          {
            label: `Copy ${HARNESSES[session.harness].providerName} session ID`,
            onSelect: () => void copy(providerSessionId),
          },
        ]
  return {
    items: [
      {
        label: "New child session",
        onSelect: () => void startSession(session.projectPath, { parentSessionId: session.id }),
      },
      "separator",
      { label: "Copy session ID", onSelect: () => void copy(session.id) },
      ...copyProviderId,
      "separator",
      { label: "Archive", onSelect: () => void request("archive", session) },
      {
        label: "Delete…",
        danger: true,
        onSelect: () => void request("delete", session),
      },
    ],
    failure,
  }
}

export function useAllSessionsActions(sessions: ReadonlyArray<Session>): {
  readonly items: ReadonlyArray<MenuItem>
} {
  const confirm = useAtomSet(sessionConfirmationAtom)
  const registry = useContext(RegistryContext)
  const request = (action: ActionOnAll) =>
    confirm({
      action,
      sessions: sessions.map((session) => ({
        session,
        unsaved: registry.get(unsavedPathsOf(session.id)),
      })),
    })
  return {
    items: [
      { label: "Archive all", onSelect: () => request("archiveAll") },
      "separator",
      { label: "Delete all…", danger: true, onSelect: () => request("deleteAll") },
    ],
  }
}
