import { Button } from "../../../core/components/button/button.tsx"
import type { LanguageNotice } from "../rules/notice.ts"
import "./language-notice.css"

const textOf = (notice: LanguageNotice) => {
  switch (notice.kind) {
    case "bundled":
      return {
        state: notice.version,
        detail: "· ivin's own, no TypeScript found in the project",
      }
    case "stopped":
      return { state: "stopped", detail: "· exited 3 times in 5 minutes" }
    case "not-initialized":
      return { state: "failed", detail: "· did not start, open the file again to retry" }
  }
}

export function LanguageNoticeBar({
  notice,
  onHide,
}: {
  notice: LanguageNotice
  onHide: () => void
}) {
  const { state, detail } = textOf(notice)
  return (
    <div className="iv-language-notice" data-notice={notice.kind} role="status">
      <span>TypeScript</span>
      <strong className="iv-language-notice__state">{state}</strong>
      <span className="iv-language-notice__detail">{detail}</span>
      <Button variant="ghost" size="sm" onClick={onHide}>
        Hide
      </Button>
    </div>
  )
}
