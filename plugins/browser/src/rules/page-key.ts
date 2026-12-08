export const pageKeyOfParams = (sessionId: string, params: Readonly<Record<string, unknown>>) => {
  const url = typeof params["url"] === "string" ? params["url"] : ""
  // Tells apart two pages opened at one address, or blank.
  // `blankId` is the name a blank page restored from an earlier version still carries.
  const pageId = params["pageId"] ?? params["blankId"]
  const id = typeof pageId === "string" ? `\n${pageId}` : ""
  return { key: `browser:${sessionId}\n${url}${id}`, url }
}
