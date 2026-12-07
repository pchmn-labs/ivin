// One page per session and opening address, which is what identifies the view.
export const pageKeyOf = (sessionId: string, url: string) => `browser:${sessionId}\n${url}`
