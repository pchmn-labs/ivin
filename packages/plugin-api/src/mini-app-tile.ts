// The letter and hue a mini-app's tile shows, the same in its card, its tab and its window.
export const miniAppTile = (app: {
  readonly id: string
  readonly name: string
}): { readonly letter: string; readonly hue: 0 | 1 | 2 | 3 | 4 | 5 } => {
  let sum = 0
  for (const char of app.id) sum = (sum + char.charCodeAt(0)) % 6
  return { letter: app.name.trim().charAt(0), hue: sum as 0 | 1 | 2 | 3 | 4 | 5 }
}
