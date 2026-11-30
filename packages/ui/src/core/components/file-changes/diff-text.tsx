import type { DiffTextProps } from "@ivin/plugin-api/ui"
import "./file-changes.css"

const SIGNS = { added: "+", removed: "−", context: "" } as const

export function DiffText({ hunks }: DiffTextProps) {
  return (
    <div className="iv-diff-text" tabIndex={0}>
      {hunks.map((hunk, index) => (
        <div key={index} className="iv-diff-text__hunk">
          {hunk.map((line, row) => (
            <div key={row} className="iv-diff-text__line" data-kind={line.kind}>
              <span className="iv-diff-text__sign" aria-hidden>
                {SIGNS[line.kind]}
              </span>
              {line.text === "" ? " " : line.text}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
