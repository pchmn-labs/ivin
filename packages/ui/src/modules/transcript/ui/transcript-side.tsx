import { useRef, type ReactNode } from "react"
import { useEdgeReveal } from "../hooks/use-edge-reveal.ts"
import "./transcript-side.css"

export function TranscriptSide({
  side = "right",
  children,
}: {
  side?: "left" | "right"
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const revealed = useEdgeReveal(ref, side)
  return (
    <div
      ref={ref}
      className="iv-transcript-side"
      data-side={side}
      data-testid={side === "right" ? "transcript-side" : "transcript-side-left"}
      data-revealed={revealed || undefined}
    >
      <span className="iv-transcript-side__dot" aria-hidden="true" />
      {children}
    </div>
  )
}
