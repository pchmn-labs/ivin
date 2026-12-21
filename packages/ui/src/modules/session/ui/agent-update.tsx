import { useAtomMount, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { HarnessVersion } from "@ivin/contracts/server"
import { Button, ErrorMessage, Icon } from "@ivin/kit"
import { AsyncResult } from "effect/reactivity"
import { Text } from "../../../core/components/text/text.tsx"
import {
  checkHarnessUpdatesAtom,
  harnessVersionsAtom,
  readHarnessVersionsAtom,
  updateHarnessOf,
} from "../../server/atoms/harness-versions.ts"
import "./agent-update.css"

const failureOf = (name: string, { failure, installed }: HarnessVersion) => {
  switch (failure) {
    case "read":
      return `Could not read which version of ${name} is installed. Run it in a terminal to see why.`
    case "check":
      return `Could not find out whether ${name} has an update. Check your connection, then check again.`
    case "update":
      return `${name} was not updated. Try again, or update it from a terminal to see why.`
    case "unchanged":
      return `The update ended, but ${name} is still at ${installed}. Update it the way you installed it.`
    case null:
      return null
  }
}

export function AgentUpdate({ name, version }: { name: string; version: HarnessVersion }) {
  const update = useAtomSet(updateHarnessOf(version.harness))
  const starting = useAtomValue(updateHarnessOf(version.harness))
  const failure = AsyncResult.isFailure(starting)
    ? failureOf(name, { ...version, failure: "update" })
    : failureOf(name, version)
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
          <Button size="sm" aria-label={`Update ${name}`} onClick={() => update()}>
            Update
          </Button>
        </span>
      )}
      {failure !== null && (
        <ErrorMessage
          message={failure}
          // An update that broke the program leaves no Update button to try again with.
          {...(version.failure === "update" &&
            version.available === null && { onRetry: () => update() })}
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
