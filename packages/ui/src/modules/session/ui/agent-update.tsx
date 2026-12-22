import { useAtomMount, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { HarnessVersion } from "@ivin/contracts/server"
import { Button, ErrorMessage, Icon } from "@ivin/kit"
import { AsyncResult } from "effect/reactivity"
import { Text } from "../../../core/components/text/text.tsx"
import {
  checkHarnessUpdatesAtom,
  harnessVersionsAtom,
  readHarnessVersionsAtom,
} from "../../server/atoms/harness-versions.ts"
import { useHarnessUpdate } from "../hooks/use-harness-update.ts"
import "./agent-update.css"

export function AgentUpdate({ name, version }: { name: string; version: HarnessVersion }) {
  const { update, failure } = useHarnessUpdate(version)
  if (version.updating)
    return (
      <span className="iv-agent-update" role="status">
        <Icon name="loader" size={14} />
        <Text size="sm" tone="muted">
          Updating {name}…
        </Text>
      </span>
    )
  return (
    <>
      {version.available !== null && (
        <span className="iv-agent-update" data-tone="accent">
          <Icon name="download" size={14} />
          <Text size="sm" tone="accent">
            {name} {version.available} is available.
          </Text>
          <Button size="sm" aria-label={`Update ${name}`} onClick={update}>
            Update
          </Button>
        </span>
      )}
      {failure !== null && (
        <ErrorMessage
          message={failure}
          // An update that broke the program leaves no Update button to try again with.
          {...(version.failure === "update" && version.available === null && { onRetry: update })}
        />
      )}
    </>
  )
}

export function AgentUpdatesRow() {
  const check = useAtomSet(checkHarnessUpdatesAtom)
  const result = useAtomValue(checkHarnessUpdatesAtom)
  useAtomMount(readHarnessVersionsAtom)
  const versions = useAtomValue(harnessVersionsAtom)
  const checked = AsyncResult.isSuccess(result) && !result.waiting
  const noneInstalled =
    checked && versions.every(({ installed, failure }) => installed === null && failure === null)
  const upToDate =
    checked &&
    versions.some(({ installed }) => installed !== null) &&
    versions.every(
      ({ available, failure, updating }) => available === null && failure === null && !updating,
    )
  return (
    <li className="iv-settings-page__setting">
      <div className="iv-settings-page__setting-text">
        <Text weight="medium">Agent updates</Text>
        <Text size="sm" tone="muted">
          An update runs the agent's own update command. Running sessions stay on their version.
        </Text>
        {result.waiting ? (
          <span className="iv-agent-update" role="status">
            <Icon name="loader" size={14} />
            <Text size="sm" tone="muted">
              Checking for updates…
            </Text>
          </span>
        ) : upToDate ? (
          <span className="iv-agent-update" role="status">
            <Icon name="check" size={14} />
            <Text size="sm" tone="muted">
              Your agents are up to date.
            </Text>
          </span>
        ) : noneInstalled ? (
          <Text size="sm" tone="muted">
            No agent is installed.
          </Text>
        ) : (
          AsyncResult.isFailure(result) && (
            <ErrorMessage message="Could not check for updates." onRetry={() => check()} />
          )
        )}
      </div>
      <Button disabled={result.waiting} onClick={() => check()}>
        Check for updates
      </Button>
    </li>
  )
}
