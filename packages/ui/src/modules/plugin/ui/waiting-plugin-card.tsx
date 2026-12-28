import type { ProjectPlugin } from "@ivin/contracts/plugin"
import { Button, ErrorMessage } from "@ivin/kit"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Text } from "../../../core/components/text/text.tsx"
import { PluginReview } from "./plugin-review.tsx"
import "./plugins-section.css"

// A plugin that waits for the user's trust, wherever it comes from.
export function WaitingPluginCard({
  plugin,
  trust,
  trusting,
  failure,
  permissionsChanged,
  source,
  action,
  below,
  takesFocus = false,
}: {
  plugin: ProjectPlugin
  trust: () => void
  trusting: boolean
  failure: string | null
  permissionsChanged: string
  // Shown above the files under review.
  source?: ReactNode
  action?: ReactNode
  below?: ReactNode
  takesFocus?: boolean
}) {
  const [reviewing, setReviewing] = useState(false)
  const buttons = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (takesFocus) buttons.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus()
  }, [takesFocus])
  const isNew = plugin.state === "new"
  return (
    <li className="iv-plugins-section__waiting">
      <div className="iv-plugins-section__line">
        <Text weight="medium">{plugin.name}</Text>
        <Text size="sm" tone="muted">
          {isNew ? "Not running" : "Running the version you trusted"}
        </Text>
        <span ref={buttons} className="iv-plugins-section__buttons">
          {action}
          <Button
            size="sm"
            variant="ghost"
            aria-label={`${reviewing ? "Hide" : "Review"} ${plugin.name}`}
            aria-expanded={reviewing}
            onClick={() => setReviewing(!reviewing)}
          >
            {reviewing ? "Hide" : "Review"}
          </Button>
          <Button
            size="sm"
            variant="primary"
            aria-label={`Trust this version of ${plugin.name}`}
            disabled={trusting}
            onClick={trust}
          >
            Trust this version
          </Button>
        </span>
      </div>
      {plugin.permissionsChanged && !isNew && (
        <Text size="xs" tone="faint">
          {permissionsChanged}
        </Text>
      )}
      {reviewing && source}
      {reviewing && (
        <PluginReview
          heading={isNew ? "Files it would run" : "What changed since you trusted it"}
          files={plugin.files}
          diff={plugin.diff}
          permissions={plugin.permissions}
          methodDescriptions={plugin.methodDescriptions}
          hasServer={plugin.hasServer}
          agentInstructions={plugin.agentInstructions}
        />
      )}
      {failure !== null && <ErrorMessage message={failure} onRetry={trust} />}
      {below}
    </li>
  )
}
