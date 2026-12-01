export const isInitializeRequest = (message: string): boolean => {
  if (!message.includes('"initialize"')) return false
  try {
    return (JSON.parse(message) as { method?: unknown }).method === "initialize"
  } catch {
    return false
  }
}
