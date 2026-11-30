// The `/name` that opens a message, as the agent reads it; a path such as `/usr/bin` is not one.
export const leadingCommand = (text: string): string | null =>
  /^\/[^\s/]+(?=\s|$)/.exec(text)?.[0] ?? null
