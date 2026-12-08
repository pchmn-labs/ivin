// One page per session and opening address, which is what identifies the view.
export const pageKeyOfParams = (sessionId: string, params: Readonly<Record<string, unknown>>) => {
  const url = typeof params["url"] === "string" ? params["url"] : ""
  // A page opened blank has no address to tell it from another blank one.
  const blank = typeof params["blankId"] === "string" ? `\n${params["blankId"]}` : ""
  return { key: `browser:${sessionId}\n${url}${blank}`, url }
}
