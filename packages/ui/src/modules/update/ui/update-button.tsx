import { useAtomValue } from "@effect/atom-react"
import { PreviewCard } from "@base-ui/react/preview-card"
import type { UpdateState } from "@ivin/contracts/update"
import { ErrorMessage, Icon, type IconName } from "@ivin/kit"
import { Markdown } from "../../../core/components/markdown/markdown.tsx"
import { checkForUpdates } from "../adapters/desktop-update.ts"
import { updateStateAtom } from "../atoms/update-state.ts"
import { useAgentUpdates } from "../hooks/use-agent-updates.ts"
import { useRestartToUpdate } from "../hooks/use-restart-to-update.ts"
import { failureMessage } from "../rules/update-message.ts"
import { AgentUpdatesButton } from "./agent-updates-button.tsx"
import { RestartDialog } from "./restart-dialog.tsx"
import "./update-button.css"

const iconOf = (state: UpdateState): IconName =>
  state.kind === "checking"
    ? "loader"
    : state.kind === "ready"
      ? "restart"
      : state.kind === "failed"
        ? "triangle-alert"
        : "download"

const labelOf = (state: UpdateState): string => {
  switch (state.kind) {
    case "checking":
      return "Checking for updates…"
    case "downloading":
      return `Downloading ivin ${state.version}…`
    case "ready":
      return "Restart to update"
    case "failed":
      return "Update failed"
    case "idle":
    case "unavailable":
      return ""
  }
}

function Card({ state, onRetry }: { state: UpdateState; onRetry: () => void }) {
  if (state.kind === "failed") {
    return <ErrorMessage message={failureMessage(state.reason)} onRetry={onRetry} />
  }
  if (state.kind === "checking") return <p className="iv-update-card__title">{labelOf(state)}</p>
  if (state.kind !== "ready" && state.kind !== "downloading") return null
  return (
    <>
      <p className="iv-update-card__title">
        {state.kind === "ready"
          ? `ivin ${state.version} is ready. Restart to update.`
          : `Downloading ivin ${state.version} (${state.percent}%)`}
      </p>
      {state.notes !== "" && (
        <div className="iv-update-card__notes">
          <p className="iv-update-card__heading">What's changed</p>
          <Markdown text={state.notes} />
        </div>
      )}
      <a className="iv-update-card__link" href={state.url} target="_blank" rel="noreferrer">
        View release on GitHub
        <Icon name="external-link" size={12} />
      </a>
    </>
  )
}

// `compact` keeps it an icon in the rail; elsewhere a ready update of ivin alone reads "Update".
export function UpdateButton({ compact = false }: { compact?: boolean }) {
  const agents = useAgentUpdates()
  const showAgents = agents.open || agents.pending
  return (
    <>
      {showAgents && <AgentUpdatesButton updates={agents} compact={compact} />}
      <IvinUpdateButton compact={compact || showAgents} />
    </>
  )
}

function IvinUpdateButton({ compact }: { compact: boolean }) {
  const state = useAtomValue(updateStateAtom)
  const restart = useRestartToUpdate()
  if (state === null || state.kind === "idle" || state.kind === "unavailable") return null

  const retry = () => void checkForUpdates()
  const onClick = () => {
    if (state.kind === "failed") return retry()
    if (state.kind === "ready") restart.request()
  }
  const pill = !compact && state.kind === "ready"
  return (
    <>
      <PreviewCard.Root>
        <PreviewCard.Trigger
          delay={300}
          render={
            <button
              type="button"
              className={
                pill
                  ? "iv-update-button iv-update-button--pill"
                  : "iv-button iv-button--icon iv-button--ghost iv-button--sm iv-update-button"
              }
              data-kind={state.kind}
              aria-label={labelOf(state)}
              onClick={onClick}
            />
          }
        >
          <Icon name={iconOf(state)} size={pill ? 12 : 14} />
          {pill && "Update"}
          {!pill && (state.kind === "ready" || state.kind === "failed") && (
            <span className="iv-update-button__dot" aria-hidden="true" />
          )}
        </PreviewCard.Trigger>
        <PreviewCard.Portal>
          <PreviewCard.Positioner side="top" align="start" sideOffset={6} collisionPadding={8}>
            <PreviewCard.Popup className="iv-update-card">
              <Card state={state} onRetry={retry} />
            </PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
      <RestartDialog restart={restart} />
    </>
  )
}
