import { LetterTile, isIconName, miniAppTile, type MiniApp } from "@ivin/plugin-api/ui"

export function AppIcon({ app, size }: { app: MiniApp; size: 16 | 20 | 32 }) {
  const { letter, hue } = miniAppTile(app)
  return (
    <LetterTile
      letter={letter}
      hue={hue}
      size={size}
      {...(isIconName(app.icon) && { icon: app.icon })}
    />
  )
}
