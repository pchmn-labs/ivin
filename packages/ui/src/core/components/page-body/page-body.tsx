import type { PageBodyProps } from "@ivin/plugin-api/ui"
import "./page-body.css"

export type { PageBodyProps }

export function PageBody({ centered = false, children }: PageBodyProps) {
  return (
    <div className="iv-page-body" data-centered={centered || undefined}>
      {children}
    </div>
  )
}
