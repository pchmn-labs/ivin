import { Button } from "../../../core/components/button/button.tsx"
import type { LanguageNotice } from "../rules/notice.ts"
import "./language-notice.css"

const NOTICES = {
  "needs-typescript-7": {
    state: "off",
    detail: "· needs TypeScript 7, or its dependencies installed",
  },
  stopped: { state: "stopped", detail: "· exited 3 times in 5 minutes" },
  "not-started": { state: "stopped", detail: "· did not start" },
} as const

export function LanguageNoticeBar({
  notice,
  onRetry,
  onHide,
}: {
  notice: LanguageNotice
  onRetry: (() => void) | null
  onHide: () => void
}) {
  const { state, detail } = NOTICES[notice]
  return (
    <div className="iv-language-notice" data-notice={notice} role="status">
      <span>TypeScript</span>
      <strong className="iv-language-notice__state">{state}</strong>
      <span className="iv-language-notice__detail">{detail}</span>
      {onRetry && (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={onHide}>
        Hide
      </Button>
    </div>
  )
}
