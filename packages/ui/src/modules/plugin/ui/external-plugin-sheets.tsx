import { useAtomValue } from "@effect/atom-react"
import type { ExternalPlugin } from "@ivin/contracts/plugin"
import { Button, ErrorMessage } from "@ivin/kit"
import { AsyncResult } from "effect/reactivity"
import { useState } from "react"
import { ActionSheet } from "../../../core/components/action-sheet/action-sheet.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { externalPluginsAtom } from "../atoms/external-plugins.ts"
import { useTrustExternalPlugin } from "../hooks/use-trust-external-plugin.ts"
import { externalSourceText } from "../rules/external-source.ts"
import { PluginReview } from "./plugin-review.tsx"
import "./project-plugin-sheets.css"

function TrustSheet({ plugin, moreWaiting }: { plugin: ExternalPlugin; moreWaiting: number }) {
  const [reviewing, setReviewing] = useState(false)
  const { trust, trusting, failure } = useTrustExternalPlugin(plugin)
  const isNew = plugin.state === "new"
  return (
    <ActionSheet
      tone="attention"
      icon="triangle-alert"
      title={
        isNew
          ? `Run the plugin “${plugin.name}” you installed?`
          : `“${plugin.name}” has a new version`
      }
      {...(moreWaiting > 0 && {
        aside: (
          <Text size="xs" tone="faint">
            {moreWaiting} more waiting
          </Text>
        ),
      })}
      actions={
        <>
          <Button
            variant="ghost"
            aria-expanded={reviewing}
            onClick={() => setReviewing(!reviewing)}
          >
            {reviewing ? "Hide" : "Review"}
          </Button>
          <Button variant="primary" disabled={trusting} onClick={trust}>
            Trust this version
          </Button>
        </>
      }
    >
      <div className="iv-project-plugin-sheet__body">
        <Text size="sm" tone="muted">
          {isNew
            ? `Installed from ${externalSourceText(plugin.source)}. It runs code in ivin, outside the agent's approvals.`
            : `Its files from ${externalSourceText(plugin.source)} changed since you trusted it. Until you trust this version, ivin keeps running the one you trusted before.`}
        </Text>
        {plugin.permissionsChanged && !isNew && (
          <Text size="sm" tone="muted">
            Its declared permissions changed.
          </Text>
        )}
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
      </div>
    </ActionSheet>
  )
}

// Asked in every project: an external plugin is the user's own, not a project's.
export function ExternalPluginSheets() {
  const result = useAtomValue(externalPluginsAtom)
  if (!AsyncResult.isSuccess(result)) return null
  const waiting = result.value.filter((plugin) => plugin.state !== "trusted")
  if (waiting[0] === undefined) return null
  return <TrustSheet key={waiting[0].id} plugin={waiting[0]} moreWaiting={waiting.length - 1} />
}
