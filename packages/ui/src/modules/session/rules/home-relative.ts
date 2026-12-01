// The user's home is read from the path itself: the UI has no way to ask the server for it.
export const homeRelative = (path: string) =>
  path.replace(/^\/(?:Users|home)\/(?!Shared(?:\/|$))[^/]+(?=\/|$)/, "~")
