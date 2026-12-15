import { changedParts } from "@ivin/contracts/diff"
import type { DiffLineData, DiffTextProps } from "@ivin/plugin-api/ui"
import "./file-changes.css"

const SIGNS = { added: "+", removed: "−", context: "" } as const

function LineText({ text, changed }: { text: string; changed: readonly [number, number] | null }) {
  if (text === "") return " "
  if (changed === null) return text
  const [from, to] = changed
  return (
    <>
      {text.slice(0, from)}
      <span className="iv-diff-text__change">{text.slice(from, to)}</span>
      {text.slice(to)}
    </>
  )
}

function Hunk({ lines }: { lines: ReadonlyArray<DiffLineData> }) {
  const parts = changedParts(lines)
  return (
    <div className="iv-diff-text__hunk">
      {lines.map((line, row) => (
        <div key={row} className="iv-diff-text__line" data-kind={line.kind}>
          <span className="iv-diff-text__sign" aria-hidden>
            {SIGNS[line.kind]}
          </span>
          <LineText text={line.text} changed={parts[row]!} />
        </div>
      ))}
    </div>
  )
}

export function DiffText({ hunks }: DiffTextProps) {
  return (
    <div className="iv-diff-text" tabIndex={0}>
      {hunks.map((hunk, index) => (
        <Hunk key={index} lines={hunk} />
      ))}
    </div>
  )
}
