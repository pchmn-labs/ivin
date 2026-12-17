import { LetterTile, isIconName, type MiniApp } from "@ivin/plugin-api/ui"
import { hueOf, letterOf } from "../rules/app-params.ts"

export function AppIcon({ app, size }: { app: MiniApp; size: 16 | 20 | 32 }) {
  return (
    <LetterTile
      letter={letterOf(app.name)}
      hue={hueOf(app.id)}
      size={size}
      {...(isIconName(app.icon) && { icon: app.icon })}
    />
  )
}
