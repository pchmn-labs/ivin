export type LanguageNotice = "needs-typescript-7" | "stopped" | "not-started"

// What the file view tells the user about the language server: nothing for a file with none or an untrusted project.
export const noticeOf = (
  resolution:
    | { readonly _tag: "server" }
    | {
        readonly _tag: "unavailable"
        readonly reason: "needs-typescript-7" | "none" | "untrusted"
      },
  connection: string | null,
): LanguageNotice | null => {
  if (resolution._tag === "server") {
    if (connection === "gave-up") return "stopped"
    if (connection === "not-initialized") return "not-started"
    return null
  }
  return resolution.reason === "needs-typescript-7" ? "needs-typescript-7" : null
}
