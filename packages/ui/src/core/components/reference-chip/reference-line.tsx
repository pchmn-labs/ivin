import type { ReferenceLineProps } from "@ivin/plugin-api/ui"
import { Icon } from "../icon/icon.tsx"
import "../../theme/tones.css"
import "./reference-line.css"

export type { ReferenceLineProps }

export function ReferenceLine({ icon, tone, href, label, title, state }: ReferenceLineProps) {
  return (
    <a className="iv-reference-line" href={href} target="_blank" rel="noreferrer">
      <span className="iv-reference-line__icon" role="img" aria-label={state} data-tone={tone}>
        <Icon name={icon} size={12} />
      </span>
      <span className="iv-reference-line__label">{label}</span>
      <span className="iv-reference-line__title">{title}</span>
    </a>
  )
}
