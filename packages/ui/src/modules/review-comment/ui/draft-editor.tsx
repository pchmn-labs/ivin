import { useState } from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { TextArea } from "../../../core/components/text-field/text-field.tsx"
import type { QuotedLine } from "../rules/review-anchor.ts"
import "./review-comment.css"

export function DraftEditor({
  label,
  initial,
  onSave,
  onCancel,
}: {
  label: string
  initial: string
  // Resolves to why the comment was not saved, or null once it was.
  onSave: (text: string) => Promise<string | null>

  onCancel: () => void
}) {
  const [text, setText] = useState(initial)
  const [failure, setFailure] = useState<string | null>(null)
  const empty = text.trim() === ""
  const save = async () => setFailure(await onSave(text.trim()))
  return (
    <div className="iv-review-editor">
      <span className="iv-review-editor__label">{label}</span>
      <TextArea
        label="Comment"
        autoFocus
        rows={2}
        placeholder="Tell the agent what to change"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation()
            onCancel()
          } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !empty) {
            void save()
          }
        }}
      />
      {failure !== null && <ErrorMessage message={failure} onRetry={() => void save()} />}
      <div className="iv-review-editor__actions">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" disabled={empty} onClick={() => void save()}>
          {initial === "" ? "Add to review" : "Save"}
        </Button>
      </div>
    </div>
  )
}

export const quoteText = (quote: ReadonlyArray<QuotedLine>) =>
  quote.map(
    (line) => `${line.kind === "added" ? "+" : line.kind === "deleted" ? "−" : " "}${line.text}`,
  )
