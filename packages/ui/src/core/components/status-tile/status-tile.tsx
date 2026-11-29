import type { StatusTileProps } from "@ivin/plugin-api/ui"
import { Icon } from "../icon/icon.tsx"
import "../../theme/tones.css"
import "./status-tile.css"

export type { StatusTileProps }

export function StatusTile({ icon, tone, dot, label }: StatusTileProps) {
  return (
    <span className="iv-status-tile" role="img" aria-label={label} data-tone={tone}>
      <span className="iv-status-tile__icon">
        <Icon name={icon} size={14} />
      </span>
      {dot === undefined ? null : <span className="iv-status-tile__dot" data-dot={dot} />}
    </span>
  )
}
