import { useState } from "react"
import { Icon } from "@ivin/kit"
import type { Step } from "../rules/turns.ts"

export function Failed({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <>
      <span className="iv-turn__dot"> · </span>
      <span className="iv-turn__failed">{count} failed</span>
    </>
  )
}

export function EarlierStepsLine({
  steps,
  open,
  fresh = false,
  onToggle,
}: {
  steps: ReadonlyArray<Step>
  open: boolean
  fresh?: boolean
  onToggle: () => void
}) {
  const [enters] = useState(fresh)
  const [counted, setCounted] = useState({ steps: steps.length, flashes: fresh ? 1 : 0 })
  if (steps.length !== counted.steps) {
    setCounted({
      steps: steps.length,
      flashes: steps.length > counted.steps ? counted.flashes + 1 : counted.flashes,
    })
  }
  return (
    <div className="iv-turn__earlier" data-fresh={enters || undefined}>
      <button
        type="button"
        className="iv-turn__earlier-line"
        aria-expanded={open}
        data-testid="earlier-steps"
        onClick={onToggle}
      >
        <span className="iv-turn__lead">
          <span className="iv-turn__ellipsis">
            <Icon name="ellipsis" size={14} />
          </span>
        </span>
        <span>
          {open && "Hide "}
          <span
            key={counted.flashes}
            className="iv-turn__count"
            data-flash={counted.flashes > 0 || undefined}
          >
            {steps.length}
          </span>{" "}
          {steps.length === 1 ? "earlier step" : "earlier steps"}
          <Failed count={steps.reduce((sum, step) => sum + step.failed, 0)} />
        </span>
        <span className="iv-turn__chevron">
          <Icon name="chevron-right" size={12} />
        </span>
      </button>
    </div>
  )
}
