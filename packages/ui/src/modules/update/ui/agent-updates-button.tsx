import { Popover } from "@base-ui/react/popover"
import type { HarnessVersion } from "@ivin/contracts/server"
import { Button, ErrorMessage, Icon, Tooltip } from "@ivin/kit"
import { HarnessMark } from "../../../core/components/harness-mark/harness-mark.tsx"
import { useHarnessUpdate } from "../../session/hooks/use-harness-update.ts"
import { HARNESSES } from "../../session/rules/harnesses.ts"
import type { AgentUpdates } from "../hooks/use-agent-updates.ts"
import "../../session/ui/status-popover.css"
import "./agent-updates-button.css"

function Row({ version }: { version: HarnessVersion }) {
  const { harness, installed, available, updating } = version
  const { name, mark } = HARNESSES[harness]
  const { update, failure } = useHarnessUpdate(version)
  return (
    <li>
      <div className="iv-agent-updates__row">
        <span className="iv-agent-updates__mark">
          <HarnessMark mark={mark} size={16} />
        </span>
        <span className="iv-agent-updates__text">
          <span className="iv-agent-updates__name">{name}</span>
          <span className="iv-agent-updates__versions">
            {available === null ? installed : `${installed} → ${available}`}
          </span>
        </span>
        <span className="iv-agent-updates__action">
          {updating ? (
            <span role="status" aria-label={`Updating ${name}`} className="iv-agent-updates__state">
              <Icon name="loader" size={14} />
            </span>
          ) : available === null && failure === null ? (
            <span
              role="img"
              aria-label={`${name} is up to date`}
              className="iv-agent-updates__state"
              data-done
            >
              <Icon name="check" size={14} />
            </span>
          ) : (
            <Button size="sm" aria-label={`Update ${name}`} onClick={update}>
              Update
            </Button>
          )}
        </span>
      </div>
      {failure !== null && !updating && <ErrorMessage message={failure} />}
    </li>
  )
}

export function AgentUpdatesButton({
  updates: { listed, pending, open, setOpen },
  compact,
}: {
  updates: AgentUpdates
  compact: boolean
}) {
  const names = listed.map(({ harness }) => HARNESSES[harness].name).join(", ")
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tooltip content={`Update ${names}`} disabled={open}>
        <Popover.Trigger
          render={
            <button
              type="button"
              className="iv-agent-updates-button"
              data-compact={compact || undefined}
              aria-label={`Agent updates: ${names}`}
            />
          }
        >
          {listed.map(({ harness }) => (
            <HarnessMark key={harness} mark={HARNESSES[harness].mark} size={14} />
          ))}
          {pending && <span className="iv-update-button__dot" aria-hidden="true" />}
        </Popover.Trigger>
      </Tooltip>
      <Popover.Portal>
        <Popover.Positioner side="top" align="end" sideOffset={6} collisionPadding={8}>
          <Popover.Popup className="iv-status-popover iv-agent-updates" aria-label="Agent updates">
            <ul className="iv-agent-updates__list">
              {listed.map((version) => (
                <Row key={version.harness} version={version} />
              ))}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
