import { RegistryContext, useAtomValue } from "@effect/atom-react"
import type { SessionAction } from "@ivin/plugin-api/ui"
import { Popover } from "@base-ui/react/popover"
import { useContext, useState, type ComponentType, type ReactElement } from "react"
import { ContributionBoundary, Slot, useReportPluginError } from "../../../app/slot-renderer.tsx"
import { IconButton, Icon } from "@ivin/kit"
import { runCommand } from "../../command/atoms/run-command.ts"
import { useKeyHint } from "../../keybinding/hooks/use-key-hint.ts"
import { sessionActionsAtom, shownSessionActionsAtom } from "../../plugin/atoms/contributions.ts"
import { shownViewLaunchersAtom, viewLaunchersAtom } from "../../view/atoms/view-launchers.ts"
import { TranscriptLaneContext } from "./transcript-lane-context.ts"
import "./session-actions.css"
import { TranscriptSide } from "./transcript-side.tsx"

interface Entry {
  readonly key: string
  readonly pluginId: string
  readonly action: SessionAction
}

// In the session header, or in the transcript's side lane while a file covers the header in full width.
type Placement = "header" | "side"

export function SessionActions({
  sessionId,
  placement,
}: {
  sessionId: string
  placement: Placement
}) {
  const actions = useAtomValue(shownSessionActionsAtom)
  const launchers = useAtomValue(shownViewLaunchersAtom)
  // Keyed by place among all, not among those shown: a button keeps its own hooks when another plugin's goes.
  const allActions = useAtomValue(sessionActionsAtom)
  const allLaunchers = useAtomValue(viewLaunchersAtom)
  const entries: ReadonlyArray<Entry> = [
    ...actions.map((entry): Entry => ({
      key: `a${allActions.indexOf(entry)}`,
      pluginId: entry.pluginId,
      action: entry.action,
    })),
    ...launchers.map((launcher): Entry => {
      const { pluginId, ...action } = launcher
      return { key: `l${allLaunchers.indexOf(launcher)}`, pluginId, action }
    }),
  ].sort((a, b) => (a.action.order ?? 0) - (b.action.order ?? 0))
  if (entries.length === 0) return null
  return (
    <div
      className="iv-session-actions"
      data-placement={placement}
      role="toolbar"
      aria-label="Session actions"
    >
      {entries.map((entry) => (
        <ActionSlot key={entry.key} sessionId={sessionId} entry={entry} placement={placement} />
      ))}
    </div>
  )
}

function ActionSlot({
  sessionId,
  entry,
  placement,
}: {
  sessionId: string
  entry: Entry
  placement: Placement
}) {
  const onError = useReportPluginError(entry.pluginId, "session action")
  return (
    <ContributionBoundary pluginId={entry.pluginId} quiet onError={onError}>
      <ActionButton
        sessionId={sessionId}
        pluginId={entry.pluginId}
        action={entry.action}
        placement={placement}
      />
    </ContributionBoundary>
  )
}

function ActionButton({
  sessionId,
  pluginId,
  action,
  placement,
}: {
  sessionId: string
  pluginId: string
  action: SessionAction
  placement: Placement
}) {
  const side = placement === "side" ? "left" : "bottom"
  const registry = useContext(RegistryContext)
  const tooltip = useKeyHint(action.title, action.command ?? "")
  const pressed = action.usePressed?.(sessionId)
  const count = action.useCount?.(sessionId) ?? 0
  const onError = useReportPluginError(pluginId, "session action icon")
  const Drawn = action.icon
  const button = (
    <IconButton
      drawn={
        <span className="iv-session-actions__icon">
          {typeof Drawn === "string" ? (
            <Icon name={Drawn} size={14} />
          ) : (
            <ContributionBoundary pluginId={pluginId} quiet onError={onError}>
              <Drawn sessionId={sessionId} />
            </ContributionBoundary>
          )}
          {count > 0 && (
            <span className="iv-session-actions__count" aria-hidden="true">
              {count}
            </span>
          )}
        </span>
      }
      label={count > 0 ? `${action.title} · ${count}` : action.title}
      tooltip={tooltip}
      tooltipSide={side}
      size="sm"
      {...(pressed !== undefined && { "aria-pressed": pressed })}
      {...(action.card === undefined &&
        action.command !== undefined && {
          onClick: () => void runCommand(registry, action.command!),
        })}
    />
  )
  if (action.card === undefined) return button
  return (
    <ActionCard
      sessionId={sessionId}
      pluginId={pluginId}
      trigger={button}
      card={action.card}
      side={side}
    />
  )
}

function ActionCard({
  sessionId,
  pluginId,
  trigger,
  card: Card,
  side,
}: {
  sessionId: string
  pluginId: string
  trigger: ReactElement
  card: ComponentType<{ readonly sessionId: string; readonly close: () => void }>
  side: "left" | "bottom"
}) {
  const [open, setOpen] = useState(false)
  const onError = useReportPluginError(pluginId, "session action card")
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Positioner
          side={side}
          align={side === "left" ? "start" : "end"}
          sideOffset={side === "left" ? 12 : 8}
          collisionPadding={8}
        >
          <Popover.Popup className="iv-session-actions__card" data-side={side}>
            <ContributionBoundary pluginId={pluginId} onError={onError}>
              <Card sessionId={sessionId} close={() => setOpen(false)} />
            </ContributionBoundary>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

// Host component for `transcript.right`: renders the session actions only while the session header is hidden.
export function HostSessionActions({ sessionId }: { sessionId: string }) {
  const { sideActions } = useContext(TranscriptLaneContext)
  if (!sideActions) return null
  return <SessionActions sessionId={sessionId} placement="side" />
}

const BLANK_LANE = { sideActions: true }

// A session with no transcript yet has no column of marks, but keeps its buttons.
export function BlankSessionActions({ sessionId }: { sessionId: string }) {
  return (
    <div className="iv-blank-side">
      <TranscriptLaneContext.Provider value={BLANK_LANE}>
        <TranscriptSide side="right">
          <Slot slot="transcript.right" props={{ sessionId }} />
        </TranscriptSide>
      </TranscriptLaneContext.Provider>
    </div>
  )
}
