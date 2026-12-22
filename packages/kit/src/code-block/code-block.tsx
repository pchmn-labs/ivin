import type { CodeBlockProps } from "../types.ts"
import { CopyButton } from "../copy-button/copy-button.tsx"
import { cutText } from "./cut-text.ts"
import "./code-block.css"

export type { CodeBlockProps }

export function CodeBlock({ text, unbounded = false, "data-testid": testId }: CodeBlockProps) {
  const cut = cutText(text)
  return (
    <div className="iv-code-block">
      <pre
        className="iv-code-block__text"
        data-unbounded={unbounded || undefined}
        data-testid={testId}
      >
        {cut === null ? text : cut.shown}
      </pre>
      {cut !== null && <p className="iv-code-block__note">{cut.note}</p>}
      <CopyButton text={() => text} />
    </div>
  )
}
