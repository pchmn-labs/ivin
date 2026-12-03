import { expect, test } from "vitest"
import {
  fileLink,
  hasFileScheme,
  inlineCodeTarget,
  pathsToCheck,
  type CheckedFiles,
  type ListedFiles,
} from "./file-link.ts"

const folder = "/Users/me/repo"

test("a relative path names a file of the working folder", () => {
  expect(fileLink("src/main.ts", folder)).toEqual({ kind: "file", path: "src/main.ts" })
  expect(fileLink("./src/../README.md", folder)).toEqual({ kind: "file", path: "README.md" })
  expect(fileLink("docs/My%20Notes.md", folder)).toEqual({ kind: "file", path: "docs/My Notes.md" })
})

test("an absolute path or a file URL inside the working folder names the same file", () => {
  expect(fileLink("/Users/me/repo/src/main.ts", folder)).toEqual({
    kind: "file",
    path: "src/main.ts",
  })
  expect(fileLink("file:///Users/me/repo/src/main.ts", folder)).toEqual({
    kind: "file",
    path: "src/main.ts",
  })
  expect(fileLink("/Users/me/repo/src/main.ts", `${folder}/`)).toEqual({
    kind: "file",
    path: "src/main.ts",
  })
})

test("a file URL on localhost, or a query after the path, names the same file", () => {
  expect(fileLink("file://localhost/Users/me/repo/src/main.ts", folder)).toEqual({
    kind: "file",
    path: "src/main.ts",
  })
  expect(fileLink("src/main.ts?plain=1#L3", folder)).toEqual({
    kind: "file",
    path: "src/main.ts",
    lines: { start: 3, end: 3 },
  })
})

test("a line or a range after the path is the lines to show", () => {
  const lines = (start: number, end = start) => ({
    kind: "file",
    path: "src/main.ts",
    lines: { start, end },
  })
  expect(fileLink("src/main.ts:42", folder)).toEqual(lines(42))
  expect(fileLink("src/main.ts:42:7", folder)).toEqual(lines(42))
  expect(fileLink("src/main.ts:42-50", folder)).toEqual(lines(42, 50))
  expect(fileLink("src/main.ts#L42", folder)).toEqual(lines(42))
  expect(fileLink("src/main.ts#L42-L50", folder)).toEqual(lines(42, 50))
  expect(fileLink("/Users/me/repo/src/main.ts#L50-L42", folder)).toEqual(lines(42, 50))
})

test("a file named like a scheme, followed by a line, is still a file", () => {
  expect(fileLink("Makefile:12", folder)).toEqual({
    kind: "file",
    path: "Makefile",
    lines: { start: 12, end: 12 },
  })
})

test("a path that leaves the working folder is outside", () => {
  expect(fileLink("/Users/me/.zshrc", folder)).toEqual({
    kind: "outside",
    path: "/Users/me/.zshrc",
  })
  expect(fileLink("/Users/me/repo-other/a.ts", folder)).toEqual({
    kind: "outside",
    path: "/Users/me/repo-other/a.ts",
  })
  expect(fileLink("../other/a.ts", folder)).toEqual({
    kind: "outside",
    path: "/Users/me/other/a.ts",
  })
  expect(fileLink("/Users/me/.zshrc:11", folder)).toEqual({
    kind: "outside",
    path: "/Users/me/.zshrc",
    lines: { start: 11, end: 11 },
  })
})

test("a path under ~ starts at the home folder, and names no file while the home folder is unknown", () => {
  const home = "/Users/me"
  expect(fileLink("~/Downloads/tests/", folder, home)).toEqual({
    kind: "outside",
    path: "/Users/me/Downloads/tests",
  })
  expect(fileLink("~/repo/src/main.ts:3", folder, home)).toEqual({
    kind: "file",
    path: "src/main.ts",
    lines: { start: 3, end: 3 },
  })
  expect(fileLink("~/.zshrc", folder)).toEqual({ kind: "none" })
  expect(fileLink("~other/.zshrc", folder, home)).toEqual({ kind: "none" })
})

test("a web link, an anchor or the working folder itself is not a file link", () => {
  for (const href of [
    "https://github.com",
    "mailto:a@b.c",
    "vscode://file/a",
    "#usage",
    "",
    "/Users/me/repo",
    "./",
  ])
    expect(fileLink(href, folder)).toEqual({ kind: "none" })
})

test("a file URL or a name followed by a line has a file scheme; a web or script URL has not", () => {
  expect(hasFileScheme("file:///Users/me/repo/a.ts")).toBe(true)
  expect(hasFileScheme("Makefile:12")).toBe(true)
  expect(hasFileScheme("main.ts:42#L1")).toBe(true)
  expect(hasFileScheme("javascript:alert(1)")).toBe(false)
  expect(hasFileScheme("https://github.com")).toBe(false)
  expect(hasFileScheme("http://localhost:3000")).toBe(false)
  expect(hasFileScheme("src/main.ts")).toBe(false)
})

const listed = (...paths: Array<string>) => ({ paths: new Set(paths), truncated: false })
const files = listed("src/main.ts", "bin/ivin", "LICENSE", ".env.example", "example.com")
const checked = (
  asked: Array<string>,
  existing: Array<string> = [],
  folders: Array<string> = [],
): CheckedFiles => ({
  asked: new Set(asked),
  existing: new Set(existing),
  folders: new Set(folders),
})
const target = (code: string, listing: ListedFiles = files, answers?: CheckedFiles) =>
  inlineCodeTarget(code, folder, listing, answers).kind

test("inline code naming a listed file, with an optional line, opens it", () => {
  for (const code of [
    "src/main.ts",
    "./src/main.ts",
    "src/main.ts:42",
    "src/main.ts:42:7",
    "src/main.ts:42-50",
    "src/main.ts#L42-L50",
    "bin/ivin",
    "LICENSE",
    ".env.example",
    "example.com",
  ])
    expect(target(code), code).toBe("file")
})

test("an absolute path or a file URL opens on its shape, inside the working folder or not", () => {
  for (const code of [
    "/Users/me/.zshrc",
    "/Users/me/.zshrc:11",
    "/Users/me/repo/src/gone.ts",
    "file:///Users/me/notes.md",
    "../other/a.ts",
  ])
    expect(target(code), code).toBe("file")
})

test("a path under ~ opens on its shape once the home folder is known", () => {
  const withHome = (code: string) =>
    inlineCodeTarget(code, folder, files, undefined, undefined, "/Users/me").kind
  expect(withHome("~/Downloads/tests/")).toBe("file")
  expect(withHome("~/.zshrc:11")).toBe("file")
  expect(withHome("~other/notes.md")).toBe("code")
  expect(withHome("~")).toBe("code")
  expect(target("~/.zshrc")).toBe("code")
  expect(pathsToCheck("`~/notes/a.md`", folder, files)).toEqual([])
})

test("a relative path the list does not hold, a branch or a name stays code", () => {
  for (const code of [
    "origin/main",
    "pchmn-labs/ivin",
    "console.log",
    "process.env",
    "src/old.ts",
    "src",
    "notes.md",
    "run.sh",
    "ivin.app",
    "npm install",
    "foo()",
    "a && b",
    "https://example.com",
    "@types/node",
    "~/.zshrc",
    "1.2.3",
    "PNPM_HOME",
    "std::vector",
    "x = 1",
    "<div>",
    "/",
    "",
  ])
    expect(target(code), code).toBe("code")
})

test("inline code naming one of the session's commands or skills stays code", () => {
  const commands = new Set(["/compact", "/usage"])
  expect(inlineCodeTarget("/compact", folder, files, undefined, commands).kind).toBe("code")
  expect(inlineCodeTarget("/compact", folder, files).kind).toBe("file")
  expect(inlineCodeTarget("/etc/hosts", folder, files, undefined, commands).kind).toBe("file")
})

const asked = checked([
  "github.com",
  "github.com/pchmn-labs/ivin",
  "docs.example.fr/a?b=1",
  "Example.COM",
  "vercel.app",
  "anthropic.ai",
  "console.log",
  "window.dev",
  "this.app",
  "notes.io",
  "shots/22.png",
  "origin/main",
  "notes.md",
  "@types/node",
  "image/png",
  "user.name",
  "src/*.ts",
])

test("a domain that names no file on disk opens as a web link", () => {
  expect(inlineCodeTarget("github.com", folder, files, asked)).toEqual({
    kind: "web",
    url: "https://github.com",
  })
  expect(inlineCodeTarget("github.com/pchmn-labs/ivin", folder, files, asked)).toEqual({
    kind: "web",
    url: "https://github.com/pchmn-labs/ivin",
  })
  for (const code of ["docs.example.fr/a?b=1", "Example.COM", "vercel.app", "anthropic.ai"])
    expect(target(code, files, asked), code).toBe("web")
  expect(target("a@example.com", files, asked)).toBe("code")
})

test("a name that looks like a property of the code is not a domain", () => {
  for (const code of ["console.log", "window.dev", "this.app", "notes.md"])
    expect(target(code, files, asked), code).toBe("code")
})

test("a path the list does not hold opens when the disk has the file, and stays code otherwise", () => {
  const answers = checked([...asked.asked], ["shots/22.png", "notes.io"])
  expect(target("shots/22.png", files, answers)).toBe("file")
  expect(target("shots/22.png:3", files, checked(["shots/22.png"], ["shots/22.png"]))).toBe("file")
  expect(target("notes.io", files, answers)).toBe("file")
  for (const code of ["origin/main", "@types/node", "image/png", "user.name", "src/*.ts"])
    expect(target(code, files, answers), code).toBe("code")
})

test("a path the disk reports as a folder of the working folder targets that folder", () => {
  const answers = checked(["src/modules", "docs/gone"], [], ["src/modules"])
  expect(inlineCodeTarget("src/modules", folder, files, answers)).toEqual({
    kind: "folder",
    path: "src/modules",
  })
  expect(inlineCodeTarget("./src/modules", folder, files, answers)).toEqual({
    kind: "folder",
    path: "src/modules",
  })
  expect(target("docs/gone", files, answers)).toBe("code")
  expect(target("src/modules", files)).toBe("code")
})

test("a path the disk has not been asked about yet stays code, even one shaped like a domain", () => {
  expect(target("shots/22.png")).toBe("code")
  expect(target("vercel.app")).toBe("code")
})

test("the paths to ask the disk about are the inline code the list does not hold", () => {
  const markdown =
    "See `src/main.ts`, `shots/22.png:3`, `shots/22.png`, `npm install`, `/abs/x.ts`.\n\n```\nin/block.ts\n```"
  expect(pathsToCheck(markdown, folder, files)).toEqual(["shots/22.png"])
  expect(pathsToCheck(markdown, folder, "loading")).toEqual([])
  expect(pathsToCheck(markdown, folder, "unreadable")).toEqual([])
})

test("while the list loads, only an absolute path opens", () => {
  expect(target("src/main.ts", "loading")).toBe("code")
  expect(target("github.com", "loading")).toBe("code")
  expect(target("/Users/me/.zshrc", "loading")).toBe("file")
})

test("when the list is truncated or unreadable, a relative path opens on its shape", () => {
  for (const listing of [{ paths: new Set<string>(), truncated: true }, "unreadable"] as const) {
    expect(target("src/old.ts", listing)).toBe("file")
    expect(target("origin/main", listing)).toBe("file")
    expect(target("LICENSE", listing)).toBe("code")
    expect(target("github.com", listing)).toBe("file")
  }
})
