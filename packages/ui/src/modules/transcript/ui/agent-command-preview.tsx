import { Suspense, lazy } from "react"
import type { AgentCommandCardProps } from "./agent-command-card.tsx"

const AgentCommandCard = lazy(() => import("./agent-command-card.tsx"))

// Mounted while the pointer is on the anchor; nothing shows until its code has loaded.
export function AgentCommandPreview(props: AgentCommandCardProps) {
  return (
    <Suspense fallback={null}>
      <AgentCommandCard {...props} />
    </Suspense>
  )
}
