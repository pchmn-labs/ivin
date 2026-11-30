const channels = (hex: string): [number, number, number] | null => {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (match === null) return null
  const value = parseInt(match[1]!, 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

// `top` over `base` at `share`, as the hex colour the search addon requires; `top` itself when either is no hex.
export const mixHex = (top: string, base: string, share: number): string => {
  const a = channels(top)
  const b = channels(base)
  if (a === null || b === null) return top
  const mixed = a.map((channel, i) => Math.round(channel * share + b[i]! * (1 - share)))
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`
}

export const searchColors = (token: (name: string) => string) => ({
  matchBackground: mixHex(token("--iv-attention"), token("--iv-bg-card"), 0.3),
  matchOverviewRuler: token("--iv-attention"),
  activeMatchBackground: token("--iv-attention"),
  activeMatchColorOverviewRuler: token("--iv-attention"),
})
