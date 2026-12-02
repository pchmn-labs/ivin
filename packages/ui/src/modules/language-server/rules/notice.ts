export type LanguageNotice =
  | { readonly kind: "bundled"; readonly version: string }
  | { readonly kind: "stopped" }
  | { readonly kind: "not-initialized" }

// What the file view tells the user about the language server: nothing for a file with none or an untrusted project.
export const noticeOf = (
  resolution:
    | { readonly _tag: "server"; readonly bundledVersion: string | null }
    | { readonly _tag: "unavailable"; readonly reason: "none" | "untrusted" },
  connection: "starting" | "on" | "not-initialized" | "ended" | "gave-up" | null,
): LanguageNotice | null => {
  if (resolution._tag !== "server") return null
  if (connection === "gave-up") return { kind: "stopped" }
  if (connection === "not-initialized") return { kind: "not-initialized" }
  return resolution.bundledVersion === null
    ? null
    : { kind: "bundled", version: resolution.bundledVersion }
}
