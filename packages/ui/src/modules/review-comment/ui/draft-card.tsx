import { useState } from "react"
import type { ReviewComment } from "@ivin/contracts/review-comment"
import { Button } from "../../../core/components/button/button.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { quoteText } from "../rules/quote-text.ts"
import "./review-comment.css"

export function DraftCard({
  comment,
  where,
  outdated,
  onEdit,
  onRemove,
}: {
  comment: ReviewComment
  where: string
  outdated: boolean
  onEdit: () => void
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="iv-review-draft" data-outdated={outdated || undefined} data-open={open}>
      <div className="iv-review-draft__head">
        <button
          type="button"
          className="iv-review-draft__toggle"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name={open ? "chevron-down" : "message"} size={14} />
          <span className="iv-review-draft__summary">
            {open ? `Draft · ${where}` : comment.text}
          </span>
          {!open && <span className="iv-review-draft__where">{where}</span>}
          {outdated && <span className="iv-review-draft__badge">Outdated</span>}
        </button>
        {open && (
          <>
            <Button variant="ghost" size="sm" onClick={onEdit}>
              Edit
            </Button>
            <Button variant="ghost" size="sm" onClick={onRemove}>
              Delete
            </Button>
          </>
        )}
      </div>
      {open && (
        <>
          {outdated && (
            <pre className="iv-review-draft__quote">{quoteText(comment.quote).join("\n")}</pre>
          )}
          <p className="iv-review-draft__text">{comment.text}</p>
        </>
      )}
    </div>
  )
}
