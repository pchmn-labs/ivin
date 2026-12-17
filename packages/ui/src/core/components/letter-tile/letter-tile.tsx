import type { LetterTileProps } from "@ivin/plugin-api/ui"
import { Icon } from "../icon/icon.tsx"
import "./letter-tile.css"

export type { LetterTileProps }

export function LetterTile({ letter, hue, icon, size = 20 }: LetterTileProps) {
  return (
    <span className="iv-letter-tile" data-hue={hue} data-size={size} aria-hidden="true">
      {icon === undefined ? (
        letter
      ) : (
        <Icon name={icon} size={size === 32 ? 20 : size === 20 ? 14 : 12} />
      )}
    </span>
  )
}
