export type LanguageNotice = "needs-typescript-7" | "stopped"

// What the file view tells the user about the language server: nothing for a file with none or an untrusted project.
export const noticeOf = (
  resolution:
    | { readonly _tag: "server" }
    | {
        readonly _tag: "unavailable"
        readonly reason: "needs-typescript-7" | "none" | "untrusted"
      },
  gaveUp: boolean,
): LanguageNotice | null => {
  if (resolution._tag === "server") return gaveUp ? "stopped" : null
  return resolution.reason === "needs-typescript-7" ? "needs-typescript-7" : null
}
