import { useState } from "react"
import "./working-comets.css"

function Ring() {
  return (
    <span className="iv-working-comets__ring">
      <span className="iv-working-comets__sweep" />
    </span>
  )
}

export function WorkingComets({ working }: { working: boolean }) {
  const [shown, setShown] = useState(working)
  if (working && !shown) setShown(true)
  if (!shown) return null
  return (
    <span
      className="iv-working-comets"
      data-leaving={!working || undefined}
      aria-hidden="true"
      onAnimationEnd={(event) => {
        if (!working && event.animationName === "iv-working-comets-out") setShown(false)
      }}
    >
      <span className="iv-working-comets__glow">
        <Ring />
      </span>
      <Ring />
    </span>
  )
}
