import type { EmptyMessageProps } from "../types.ts"
import "./empty-message.css"

export type { EmptyMessageProps }

export function EmptyMessage({ children, ...rest }: EmptyMessageProps) {
  return (
    <p {...rest} className="iv-empty-message">
      {children}
    </p>
  )
}
