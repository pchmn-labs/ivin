import type { BlockProps } from "@ivin/plugin-api/ui"
import "./block.css"

export type { BlockProps }

export function Block({ tone = "subtle", padding = 3, action, children, ...rest }: BlockProps) {
  const className = `iv-block iv-block--${tone} iv-block--pad-${padding}`
  if (action === undefined)
    return (
      <div {...rest} className={className}>
        {children}
      </div>
    )
  return (
    <div {...rest} className={`${className} iv-block--with-action`}>
      <div className="iv-block__body">{children}</div>
      {action}
    </div>
  )
}
