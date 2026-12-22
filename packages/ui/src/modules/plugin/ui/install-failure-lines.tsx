import { CodeBlock, ErrorMessage } from "@ivin/kit"
import type { InstallFailure } from "../rules/install-failure.ts"
import "./install-plugin.css"

export function InstallFailureLines({
  failure,
  onRetry,
}: {
  failure: InstallFailure
  onRetry?: () => void
}) {
  return (
    <div className="iv-install-failure">
      <ErrorMessage message={failure.message} {...(onRetry !== undefined && { onRetry })} />
      {failure.gitOutput !== undefined && <CodeBlock text={failure.gitOutput} />}
    </div>
  )
}
