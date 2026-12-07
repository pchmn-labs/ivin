import { useRef, type ReactNode } from "react"
import { useEdgeReveal } from "../hooks/use-edge-reveal.ts"
import "./transcript-side.css"

export function TranscriptSide({ children }: { children: ReactNode }) {
  const side = useRef<HTMLDivElement>(null)
  const revealed = useEdgeReveal(side)
  return (
    <div
      ref={side}
      className="iv-transcript-side"
      data-testid="transcript-side"
      data-revealed={revealed || undefined}
    >
      {children}
    </div>
  )
}
