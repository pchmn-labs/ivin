// One page per session and opening address, which is what identifies the view.
export const pageKeyOfParams = (sessionId: string, params: Readonly<Record<string, unknown>>) => {
  const url = typeof params["url"] === "string" ? params["url"] : ""
  return { key: `browser:${sessionId}\n${url}`, url }
}
