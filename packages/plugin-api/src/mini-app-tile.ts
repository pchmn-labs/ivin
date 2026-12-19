import type { MiniAppAccent } from "./types.ts"

type Hue = 0 | 1 | 2 | 3 | 4 | 5

// The letter and hue a mini-app's tile shows, the same in its card, its tab and its window.
export const miniAppTile = (app: {
  readonly id: string
  readonly name: string
  readonly accent?: MiniAppAccent | null | undefined
}): { readonly letter: string; readonly hue: Hue } => {
  const letter = app.name.trim().charAt(0)
  if (app.accent != null) return { letter, hue: Number(app.accent.slice(4)) as Hue }
  let sum = 0
  for (const char of app.id) sum = (sum + char.charCodeAt(0)) % 6
  return { letter, hue: sum as Hue }
}
