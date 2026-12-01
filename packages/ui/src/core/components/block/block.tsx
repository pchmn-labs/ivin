import type { BlockProps } from "@ivin/plugin-api/ui"
import "./block.css"

export type { BlockProps }

export function Block({ tone = "subtle", padding = 3, action, children, ...rest }: BlockProps) {
  return (
    <div
      {...rest}
      className={`iv-block iv-block--${tone} iv-block--pad-${padding}${action === undefined ? "" : " iv-block--with-action"}`}
    >
      {action === undefined ? children : <div className="iv-block__body">{children}</div>}
      {action}
    </div>
  )
}
