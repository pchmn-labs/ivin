export interface LineRange {
  readonly start: number
  readonly end: number
}

export type FileLink =
  | { readonly kind: "file"; readonly path: string; readonly lines?: LineRange }
  | { readonly kind: "outside"; readonly path: string; readonly lines?: LineRange }
  | { readonly kind: "none" }

const NONE: FileLink = { kind: "none" }
const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/
const FILE_URL = /^file:\/\/(?:localhost)?(?=\/)/
const NAME_AND_LINE = /^[^:/]+:\d+(?::\d+|-\d+)?$/
const LINE_SUFFIX = /:(\d+)(?::\d+|-(\d+))?$/
const LINE_FRAGMENT = /^L(\d+)(?:C\d+)?(?:-L?(\d+)(?:C\d+)?)?$/

const splitHref = (href: string) => {
  const [beforeHash = "", fragment = ""] = href.split(/#(.*)/s)
  return { target: beforeHash.split("?")[0]!, fragment }
}

// What reads as a scheme to a URL parser but names a file: `file:///…`, `Makefile:12`.
export const hasFileScheme = (href: string) => {
  const { target } = splitHref(href)
  return FILE_URL.test(target) || NAME_AND_LINE.test(target)
}

const range = (start: string, end: string | undefined): LineRange => {
  const [a, b] = [Number(start), Number(end ?? start)]
  return { start: Math.min(a, b), end: Math.max(a, b) }
}

const normalized = (absolute: string) => {
  const segments: Array<string> = []
  for (const segment of absolute.split("/")) {
    if (segment === "" || segment === ".") continue
    if (segment === "..") segments.pop()
    else segments.push(segment)
  }
  return `/${segments.join("/")}`
}

const decoded = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return null
  }
}

const inHome = (path: string, homeFolder: string | undefined) => {
  if (!path.startsWith("~")) return path
  return path.startsWith("~/") && homeFolder !== undefined ? `${homeFolder}${path.slice(1)}` : null
}

export const fileLink = (href: string, workingFolder: string, homeFolder?: string): FileLink => {
  let { target, fragment } = splitHref(href)
  const fileUrl = FILE_URL.exec(target)
  if (fileUrl) target = target.slice(fileUrl[0].length)
  else if (SCHEME.test(target) && !NAME_AND_LINE.test(target)) return NONE

  const suffix = LINE_SUFFIX.exec(target)
  const fromFragment = LINE_FRAGMENT.exec(fragment)
  const lines = suffix
    ? range(suffix[1]!, suffix[2])
    : fromFragment
      ? range(fromFragment[1]!, fromFragment[2])
      : undefined
  if (suffix) target = target.slice(0, suffix.index)

  const text = decoded(target)
  const path = text === null ? null : inHome(text, homeFolder)
  if (path === null || path === "") return NONE
  const folder = normalized(workingFolder)
  const absolute = normalized(path.startsWith("/") ? path : `${folder}/${path}`)
  if (absolute === folder) return NONE
  const inside = absolute.startsWith(`${folder}/`)
  const found = inside
    ? ({ kind: "file", path: absolute.slice(folder.length + 1) } as const)
    : ({ kind: "outside", path: absolute } as const)
  return lines ? { ...found, lines } : found
}

export const isOutsidePath = (path: string): boolean => path.startsWith("/")

const URL_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//
const LINE_TAIL = /(?::\d+(?::\d+|-\d+)?|#L\d+(?:-L?\d+)?)$/
const NOT_IN_PATH = /[\s()<>{}[\]'"`,;:&|=*?$!#\\^]/
const EXTENSION = /\.[a-zA-Z0-9]*[a-zA-Z][a-zA-Z0-9]*$/
// Top-level domains that are rarely a file extension or a property name: `.md`, `.sh`, `.store` or `.page` are.
const DOMAIN =
  /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|io|dev|co|app|ai|xyz|tech|cloud|info|me|edu|gov|eu|us|uk|fr|de|nl|be|ch|es|se|dk|fi|pt|jp|cn|br|kr|ca|au|tv|fm|gg|ly)(?::\d+)?(?:\/\S*)?$/i
// A first label that names a value of the code, as in `window.dev` or `this.app`.
const IDENTIFIER_HEADS = new Set([
  "console",
  "window",
  "document",
  "process",
  "this",
  "self",
  "globalThis",
  "global",
  "module",
  "exports",
  "props",
  "state",
  "ctx",
  "req",
  "res",
  "args",
  "options",
  "config",
  "event",
  "navigator",
  "location",
])

const isDomain = (code: string) =>
  DOMAIN.test(code) &&
  !/[()]/.test(code) &&
  !IDENTIFIER_HEADS.has(code.split(".")[0]!.toLowerCase())

export type ListedFiles =
  | { readonly paths: ReadonlySet<string>; readonly truncated: boolean }
  | "loading"
  | "unreadable"

export interface CheckedFiles {
  readonly asked: ReadonlySet<string>
  readonly existing: ReadonlySet<string>
  readonly folders: ReadonlySet<string>
}

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((path) => b.has(path))

export const sameCheckedFiles = (a: CheckedFiles, b: CheckedFiles) =>
  sameSet(a.asked, b.asked) && sameSet(a.existing, b.existing) && sameSet(a.folders, b.folders)

export const NOTHING_CHECKED: CheckedFiles = {
  asked: new Set(),
  existing: new Set(),
  folders: new Set(),
}

export type InlineCodeTarget =
  | { readonly kind: "file" }
  | { readonly kind: "folder"; readonly path: string }
  | { readonly kind: "web"; readonly url: string }
  | { readonly kind: "code" }

const FILE: InlineCodeTarget = { kind: "file" }
const CODE: InlineCodeTarget = { kind: "code" }

const pathPart = (code: string): string | null => {
  const target = (code.startsWith("file://") ? code.slice(7) : code).replace(LINE_TAIL, "")
  if (URL_SCHEME.test(target) || NOT_IN_PATH.test(target) || /^(?:@|~(?!\/))/.test(target))
    return null
  return /[a-zA-Z]/.test(target) ? target : null
}

const isPathShaped = (target: string) => target.includes("/") || EXTENSION.test(target)

export const pathToCheck = (
  code: string,
  workingFolder: string,
  files: ListedFiles,
): string | null => {
  if (files === "loading" || files === "unreadable" || files.truncated) return null
  const target = pathPart(code)
  if (target === null || target.startsWith("/") || !isPathShaped(target)) return null
  const link = fileLink(code, workingFolder)
  return link.kind === "file" && !files.paths.has(link.path) ? link.path : null
}

const INLINE_CODE = /`([^`\n]+)`/g
const FENCED_CODE = /```[\s\S]*?(?:```|$)/g

const PATH_LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g

export const inlineCodesOf = (markdown: string): ReadonlyArray<string> =>
  Array.from(markdown.replace(FENCED_CODE, "").matchAll(INLINE_CODE), ([, code = ""]) => code)

// Links written `[src/a.ts](src/a.ts)`, whose text is their target.
export const pathLinksOf = (markdown: string): ReadonlyArray<string> =>
  Array.from(markdown.replace(FENCED_CODE, "").matchAll(PATH_LINK))
    .filter(([, text, href]) => text === href)
    .map(([, , href = ""]) => href)

export const linkTargetsOf = (markdown: string): ReadonlyArray<string> => [
  ...inlineCodesOf(markdown),
  ...pathLinksOf(markdown),
]

export const pathsToCheck = (markdown: string, workingFolder: string, files: ListedFiles) =>
  pathsToCheckAmong(linkTargetsOf(markdown), workingFolder, files)

export const pathsToCheckAmong = (
  targets: ReadonlyArray<string>,
  workingFolder: string,
  files: ListedFiles,
): ReadonlyArray<string> => {
  const paths = new Set<string>()
  for (const code of targets) {
    const path = pathToCheck(code, workingFolder, files)
    if (path !== null) paths.add(path)
  }
  return [...paths]
}

// Nothing checks a path outside the working folder, so only a name with an extension passes for a file there.
export const outsideFileShaped = (code: string): boolean => {
  const target = code.replace(LINE_TAIL, "")
  return EXTENSION.test(target.slice(target.lastIndexOf("/") + 1))
}

export const inlineCodeTarget = (
  code: string,
  workingFolder: string,
  files: ListedFiles,
  checked: CheckedFiles = NOTHING_CHECKED,
  commandNames: ReadonlySet<string> = new Set(),
  homeFolder?: string,
): InlineCodeTarget => {
  if (commandNames.has(code)) return CODE
  const target = pathPart(code)
  const link = target === null ? NONE : fileLink(code, workingFolder, homeFolder)
  if (target !== null && link.kind !== "none") {
    if (/^[/~]/.test(target) || link.kind === "outside") return isPathShaped(target) ? FILE : CODE
    if (files === "unreadable" || (files !== "loading" && files.truncated))
      return isPathShaped(target) ? FILE : CODE
    // Text alone cannot tell `origin/main` from `src/main`: the listed files, then the disk, decide.
    if (files !== "loading" && files.paths.has(link.path)) return FILE
    const path = pathToCheck(code, workingFolder, files)
    if (path !== null) {
      if (!checked.asked.has(path)) return CODE
      if (checked.existing.has(path)) return FILE
      if (checked.folders.has(path)) return { kind: "folder", path }
    }
  }
  return files !== "loading" && isDomain(code) ? { kind: "web", url: `https://${code}` } : CODE
}
