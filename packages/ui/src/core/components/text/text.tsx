import type { TextProps } from "@ivin/plugin-api/ui"
import "./text.css"

export type { TextProps }

export function Text({
  as: Tag = "span",
  size = "md",
  tone = "default",
  weight = "regular",
  mono = false,
  code = false,
  italic = false,
  preWrap = false,
  truncate = false,
  lines,
  shimmer = false,
  visuallyHidden = false,
  children,
  ...rest
}: TextProps) {
  const classes = [
    "iv-text",
    `iv-text--${size}`,
    `iv-text--${tone}`,
    `iv-text--${weight}`,
    mono && "iv-text--mono",
    code && "iv-text--code",
    italic && "iv-text--italic",
    preWrap && "iv-text--pre-wrap",
    truncate && "iv-text--truncate",
    lines !== undefined && `iv-text--lines-${lines}`,
    shimmer && "iv-shimmer",
    visuallyHidden && "iv-visually-hidden",
  ]
    .filter(Boolean)
    .join(" ")
  return (
    <Tag {...rest} className={classes}>
      {children}
    </Tag>
  )
}
