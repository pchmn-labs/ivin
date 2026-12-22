import type { StatusDotProps } from "../types.ts"
import "./status-dot.css"

export type { StatusDotProps }

export function StatusDot({ tone, ring = false, label }: StatusDotProps) {
  return (
    <span
      className="iv-status-dot"
      data-tone={tone}
      data-ring={ring || undefined}
      role="img"
      aria-label={label}
    />
  )
}
