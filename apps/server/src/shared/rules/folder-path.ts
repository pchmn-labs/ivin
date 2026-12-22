// The names of a path relative to the working folder, or null when it could leave it.
export const relativeNames = (path: string): ReadonlyArray<string> | null => {
  if (path.startsWith("/") || path.includes("\\") || path.includes("\0")) return null
  const names = path.split("/").filter((name) => name !== "" && name !== ".")
  return names.includes("..") ? null : names
}

export const isWithin = (folder: string, path: string): boolean =>
  path === folder || path.startsWith(folder.endsWith("/") ? folder : `${folder}/`)

export const resolveFrom = (base: string, path: string): string => {
  const names: string[] = []
  for (const name of `${base}/${path}`.split("/")) {
    if (name === "..") names.pop()
    else if (name !== "" && name !== ".") names.push(name)
  }
  return `/${names.join("/")}`
}

// A `.git` entry at any depth of the folder: a repository's internals, or a worktree's pointer file.
export const isInsideGitFolder = (root: string, path: string): boolean =>
  isWithin(root, path) && path.slice(root.length).split("/").includes(".git")
