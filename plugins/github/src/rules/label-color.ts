// GitHub gives a label's colour as six hex digits, without the "#".
export const labelColor = (color: unknown): { color?: string } =>
  typeof color === "string" && /^[0-9a-f]{6}$/i.test(color) ? { color: `#${color}` } : {}
