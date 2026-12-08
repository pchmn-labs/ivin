import type { ReactNode } from "react"
import "./forge-label.css"

export function ForgeLabel({
  color,
  children,
  "data-label": dataLabel,
}: {
  color: string | undefined
  children: ReactNode
  "data-label"?: boolean
}) {
  return (
    <span className="iv-forge-label" data-color={color} data-label={dataLabel}>
      {children}
    </span>
  )
}
