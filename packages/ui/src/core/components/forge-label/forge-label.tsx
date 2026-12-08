import type { HTMLAttributes, ReactNode } from "react"
import "./forge-label.css"

export function ForgeLabel({
  color,
  children,
  ...rest
}: { color: string | undefined; children: ReactNode } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span {...rest} className="iv-forge-label" data-color={color}>
      {children}
    </span>
  )
}
