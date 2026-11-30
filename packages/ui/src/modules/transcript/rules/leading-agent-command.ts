export const leadingAgentCommand = (text: string): string | null =>
  /^\/[^\s/]+(?=\s|$)/.exec(text)?.[0] ?? null
