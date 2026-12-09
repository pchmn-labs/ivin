import { useAtomValue } from "@effect/atom-react"
import { PreviewCard } from "@base-ui/react/preview-card"
import type { UpdateState } from "@ivin/contracts/update"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import type { IconName } from "../../../core/components/icon/icon.tsx"
import { Markdown } from "../../../core/components/markdown/markdown.tsx"
import { checkForUpdates } from "../adapters/desktop-update.ts"
import { updateStateAtom } from "../atoms/update-state.ts"
import { useRestartToUpdate } from "../hooks/use-restart-to-update.ts"
import { failureMessage } from "../rules/update-message.ts"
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

export function UpdateButton() {
  const state = useAtomValue(updateStateAtom)
  const restart = useRestartToUpdate()
  if (state === null || state.kind === "idle" || state.kind === "unavailable") return null

  const retry = () => void checkForUpdates()
  const onClick = () => {
    if (state.kind === "failed") return retry()
    if (state.kind === "ready") restart.request()
  }
  return (
    <>
      <PreviewCard.Root>
        <PreviewCard.Trigger
          delay={300}
          render={
            <button
              type="button"
              className="iv-button iv-button--icon iv-button--ghost iv-button--sm iv-update-button"
              data-kind={state.kind}
              aria-label={labelOf(state)}
              onClick={onClick}
            />
          }
        >
          <Icon name={iconOf(state)} size={14} />
          {(state.kind === "ready" || state.kind === "failed") && (
            <span className="iv-update-button__dot" aria-hidden="true" />
          )}
        </PreviewCard.Trigger>
        <PreviewCard.Portal>
          <PreviewCard.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={8}>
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
