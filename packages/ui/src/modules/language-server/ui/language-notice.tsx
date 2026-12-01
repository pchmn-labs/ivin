import { Button } from "../../../core/components/button/button.tsx"
import type { LanguageNotice } from "../rules/notice.ts"
import "./language-notice.css"

const NOTICES = {
  "needs-typescript-7": {
    state: "off",
    detail: "· needs TypeScript 7, or its dependencies installed",
  },
  stopped: { state: "stopped", detail: "· exited 3 times in 5 minutes" },
  "not-initialized": { state: "failed", detail: "· did not start, open the file again to retry" },
} as const

export function LanguageNoticeBar({
  notice,
  onHide,
}: {
  notice: LanguageNotice
  onHide: () => void
}) {
  const { state, detail } = NOTICES[notice]
  return (
    <div className="iv-language-notice" data-notice={notice} role="status">
      <span>TypeScript</span>
      <strong className="iv-language-notice__state">{state}</strong>
      <span className="iv-language-notice__detail">{detail}</span>
      <Button variant="ghost" size="sm" onClick={onHide}>
        Hide
      </Button>
    </div>
  )
}
