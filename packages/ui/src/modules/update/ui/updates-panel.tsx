import { useAtomValue } from "@effect/atom-react"
import { useState } from "react"
import type { UpdateState } from "@ivin/contracts/update"
import { Button } from "../../../core/components/button/button.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { Markdown } from "../../../core/components/markdown/markdown.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { checkForUpdates } from "../adapters/desktop-update.ts"
import { updateStateAtom } from "../atoms/update-state.ts"
import { useRestartToUpdate } from "../hooks/use-restart-to-update.ts"
import { failureMessage, UNAVAILABLE } from "../rules/update-message.ts"
import { RestartDialog } from "./restart-dialog.tsx"
import "./updates-panel.css"

function Status({
  state,
  upToDate,
  onRetry,
}: {
  state: UpdateState
  upToDate: boolean
  onRetry: () => void
}) {
  switch (state.kind) {
    case "checking":
      return (
        <span className="iv-updates-panel__status">
          <Icon name="loader" size={14} />
          <Text size="sm" tone="muted">
            Checking for updates…
          </Text>
        </span>
      )
    case "downloading":
      return (
        <span className="iv-updates-panel__download">
          <Text size="sm" tone="muted">
            Downloading ivin {state.version}… {state.percent}%
          </Text>
          <progress
            className="iv-updates-panel__progress"
            max={100}
            value={state.percent}
            aria-label={`Downloading ivin ${state.version}`}
          />
        </span>
      )
    case "ready":
      return (
        <span className="iv-updates-panel__status" data-tone="accent">
          <Icon name="download" size={14} />
          <Text size="sm" tone="accent">
            ivin {state.version} is ready. Restart to update.
          </Text>
        </span>
      )
    case "failed":
      return <ErrorMessage message={failureMessage(state.reason)} onRetry={onRetry} />
    case "unavailable":
      return (
        <span className="iv-updates-panel__status">
          <Text size="sm" tone="muted">
            {UNAVAILABLE}
          </Text>
        </span>
      )
    case "idle":
      // Idle also means no check has run yet, so only a check made here can say up to date.
      return upToDate ? (
        <span className="iv-updates-panel__status">
          <Icon name="check" size={14} />
          <Text size="sm" tone="muted">
            ivin is up to date.
          </Text>
        </span>
      ) : null
  }
}

export function UpdatesPanel() {
  const state = useAtomValue(updateStateAtom)
  const [upToDate, setUpToDate] = useState(false)
  const restart = useRestartToUpdate()
  if (state === null) return null

  const check = () => {
    setUpToDate(false)
    void checkForUpdates().then((next) => setUpToDate(next.kind === "idle"))
  }
  const release = state.kind === "downloading" || state.kind === "ready" ? state : null
  return (
    <div className="iv-updates-panel" data-kind={state.kind}>
      <div className="iv-updates-panel__head">
        <div className="iv-updates-panel__text">
          <Text size="xs" tone="faint">
            Installed version
          </Text>
          <span className="iv-updates-panel__version">{state.current}</span>
          <Status state={state} upToDate={upToDate} onRetry={check} />
        </div>
        {state.kind === "unavailable" ? null : state.kind === "ready" ? (
          <Button variant="primary" onClick={restart.request}>
            Restart to update
          </Button>
        ) : (
          <Button
            variant="secondary"
            disabled={state.kind === "checking" || state.kind === "downloading"}
            onClick={check}
          >
            Check for updates
          </Button>
        )}
      </div>
      {release !== null && (
        <div className="iv-updates-panel__release">
          <div className="iv-updates-panel__release-head">
            <Text weight="medium">What's new in {release.version}</Text>
            <a
              className="iv-updates-panel__link"
              href={release.url}
              target="_blank"
              rel="noreferrer"
            >
              View release on GitHub
              <Icon name="external-link" size={12} />
            </a>
          </div>
          {release.notes !== "" && (
            <div className="iv-updates-panel__notes">
              <Markdown text={release.notes} />
            </div>
          )}
        </div>
      )}
      <RestartDialog restart={restart} />
    </div>
  )
}
