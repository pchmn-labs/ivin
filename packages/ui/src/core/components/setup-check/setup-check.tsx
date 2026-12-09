import type { SetupCheckProps } from "@ivin/plugin-api/ui"
import { createContext, useContext, useEffect } from "react"
import { Button } from "../button/button.tsx"
import { CodeBlock } from "../code-block/code-block.tsx"
import { Icon } from "../icon/icon.tsx"
import { Text } from "../text/text.tsx"
import "./setup-check.css"

export type { SetupCheckProps }

// Lets the step around a check, a plugin's too, offer to go on without what is missing.
export const SetupCheckReport = createContext<((state: SetupCheckProps["state"]) => void) | null>(
  null,
)

function StateIcon({ state }: { state: SetupCheckProps["state"] }) {
  if (state === "checking") return <Icon name="loader" size={14} label="Checking" />
  if (state === "ready") return <Icon name="circle-check" size={14} label="Ready" />
  if (state === "missing") return <Icon name="triangle-alert" size={14} label="Missing" />
  return <Icon name="circle-alert" size={14} label="Check failed" />
}

export function SetupCheck({ name, mark, state, detail, fix, onCheck }: SetupCheckProps) {
  const report = useContext(SetupCheckReport)
  useEffect(() => report?.(state), [report, state])
  return (
    <div className="iv-setup-check">
      <div className="iv-setup-check__card" data-state={state}>
        <span className="iv-setup-check__mark">{mark}</span>
        <div className="iv-setup-check__body">
          <Text weight="semibold">{name}</Text>
          {state === "checking" ? (
            <Text size="sm" tone="faint" shimmer>
              Checking…
            </Text>
          ) : (
            <Text
              size="sm"
              tone={state === "ready" ? "muted" : state === "missing" ? "attention" : "danger"}
              mono={state === "ready"}
              truncate={state === "ready"}
              {...(state === "ready" && { title: detail })}
            >
              {detail}
            </Text>
          )}
        </div>
        <span className="iv-setup-check__state" data-state={state}>
          <StateIcon state={state} />
        </span>
      </div>
      {(state === "missing" || state === "failed") && (
        <div className="iv-setup-check__fix">
          {state === "missing" && fix !== undefined && <CodeBlock text={fix} />}
          <div>
            <Button variant="secondary" size="sm" icon="restart" onClick={onCheck}>
              Check again
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
