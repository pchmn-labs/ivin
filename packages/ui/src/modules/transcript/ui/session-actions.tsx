import { RegistryContext, useAtomValue } from "@effect/atom-react"
import type { SessionAction } from "@ivin/plugin-api/ui"
import { useContext } from "react"
import { ContributionBoundary, useReportPluginError } from "../../../app/slot-renderer.tsx"
import { IconButton } from "../../../core/components/button/button.tsx"
import { runCommand } from "../../command/atoms/run-command.ts"
import { useKeyHint } from "../../keybinding/hooks/use-key-hint.ts"
import { sessionActionsAtom } from "../../plugin/atoms/contributions.ts"
import { viewLaunchersAtom } from "../../view/atoms/view-launchers.ts"
import "./session-actions.css"
import { TranscriptSide } from "./transcript-side.tsx"

interface Entry {
  readonly key: string
  readonly pluginId: string
  readonly action: SessionAction
}

export function SessionActions({ sessionId }: { sessionId: string }) {
  const actions = useAtomValue(sessionActionsAtom)
  const launchers = useAtomValue(viewLaunchersAtom)
  const entries: ReadonlyArray<Entry> = [
    ...actions.map(({ pluginId, action }, at): Entry => ({ key: `a${at}`, pluginId, action })),
    ...launchers.map(({ pluginId, ...action }, at): Entry => ({ key: `l${at}`, pluginId, action })),
  ].sort((a, b) => (a.action.order ?? 0) - (b.action.order ?? 0))
  if (entries.length === 0) return null
  return (
    <div className="iv-session-actions" role="toolbar" aria-label="Session actions">
      {entries.map((entry) => (
        <ActionSlot key={entry.key} sessionId={sessionId} entry={entry} />
      ))}
    </div>
  )
}

function ActionSlot({ sessionId, entry }: { sessionId: string; entry: Entry }) {
  const onError = useReportPluginError(entry.pluginId, "session action")
  return (
    <ContributionBoundary pluginId={entry.pluginId} quiet onError={onError}>
      <ActionButton sessionId={sessionId} pluginId={entry.pluginId} action={entry.action} />
    </ContributionBoundary>
  )
}

function ActionButton({
  sessionId,
  pluginId,
  action,
}: {
  sessionId: string
  pluginId: string
  action: SessionAction
}) {
  const registry = useContext(RegistryContext)
  const tooltip = useKeyHint(action.title, action.command)
  const pressed = action.usePressed?.(sessionId)
  const onError = useReportPluginError(pluginId, "session action icon")
  const Drawn = action.icon
  return (
    <IconButton
      {...(typeof Drawn === "string"
        ? { icon: Drawn }
        : {
            drawn: (
              <span className="iv-session-actions__icon">
                <ContributionBoundary pluginId={pluginId} quiet onError={onError}>
                  <Drawn sessionId={sessionId} />
                </ContributionBoundary>
              </span>
            ),
          })}
      label={action.title}
      tooltip={tooltip}
      tooltipSide="left"
      size="sm"
      {...(pressed !== undefined && { "aria-pressed": pressed })}
      onClick={() => void runCommand(registry, action.command)}
    />
  )
}

// A session with no transcript yet has no column of marks, but keeps its buttons.
export function BlankSessionActions({ sessionId }: { sessionId: string }) {
  return (
    <div className="iv-blank-side">
      <TranscriptSide>
        <SessionActions sessionId={sessionId} />
      </TranscriptSide>
    </div>
  )
}
