// One page per session, opening address and `pageId`, which is what identifies the view.
export const pageKeyOfParams = (sessionId: string, params: Readonly<Record<string, unknown>>) => {
  const url = typeof params["url"] === "string" ? params["url"] : ""
  // Tells apart two pages opened at one address, or blank.
  const id = typeof params["pageId"] === "string" ? `\n${params["pageId"]}` : ""
  return { key: `browser:${sessionId}\n${url}${id}`, url }
}
