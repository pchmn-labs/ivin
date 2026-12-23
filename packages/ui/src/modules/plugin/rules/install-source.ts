export interface InstallDraft {
  readonly url: string
  readonly path: string
  readonly ref: string
}
export const EMPTY_DRAFT: InstallDraft = { url: "", path: "", ref: "" }

// The address GitHub shows for a folder. A branch with a slash cannot be told from the folder: its first part is taken.
const fromFolderLink = (text: string): InstallDraft | null => {
  const match =
    /^(https:\/\/github\.com\/[^/\s]+\/[^/\s]+)\/tree\/([^/\s?#]+)(?:\/([^\s?#]*))?(?:[?#]\S*)?$/.exec(
      text,
    )
  return match === null
    ? null
    : {
        url: `${match[1]}.git`,
        ref: decoded(match[2]!),
        path: decoded(match[3] ?? "").replace(/\/+$/, ""),
      }
}

const decoded = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

const fromCommand = (text: string): InstallDraft | null => {
  const words = /^(?:\$\s+)?ivin\s+plugin\s+install\s+(.+)$/.exec(text)?.[1]?.split(/\s+/)
  if (words === undefined) return null
  const read = { url: "", path: "", ref: "" }
  for (let at = 0; at < words.length; at++) {
    const option = /^--(path|ref)(?:=(.*))?$/.exec(words[at]!)
    if (option === null) read.url ||= words[at]!
    else read[option[1] as "path" | "ref"] = option[2] ?? words[++at] ?? ""
  }
  const link = fromFolderLink(read.url)
  return link === null
    ? read
    : { url: link.url, path: read.path || link.path, ref: read.ref || link.ref }
}

// What was typed in the URL field, spread over every field when it says more than a URL.
export const withUrl = (draft: InstallDraft, text: string): InstallDraft =>
  fromCommand(text.trim()) ?? fromFolderLink(text.trim()) ?? { ...draft, url: text }
