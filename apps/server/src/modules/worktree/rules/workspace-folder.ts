const nameOf = (folder: string) => folder.slice(folder.lastIndexOf("/") + 1)

// Where a session that stays on the checkouts starts: the first folder, with the others as extra
// directories.
export const checkoutStart = (folders: readonly string[]) => {
  const [first] = folders
  if (first === undefined) return null
  return { cwd: first, extraDirectories: folders.slice(1) }
}

// A subfolder of the working folder per project folder: its name, `-2`, `-3` when names collide.
export const subfolderNames = (folders: readonly string[]) => {
  const used = new Set<string>()
  return folders.map((folder) => {
    const name = nameOf(folder)
    let candidate = name
    for (let n = 2; used.has(candidate); n++) candidate = `${name}-${n}`
    used.add(candidate)
    return candidate
  })
}

// `ivin/<8 characters of the id>`, or with `-2`, `-3` when a repository has it or its folder exists.
export const freeWorkspaceBranch = (
  sessionId: string,
  isTaken: (branch: string) => boolean,
): string => {
  const first = `ivin/${sessionId.slice(0, 8)}`
  for (let n = 1; ; n++) {
    const branch = n === 1 ? first : `${first}-${n}`
    if (!isTaken(branch)) return branch
  }
}

export const WORKING_FOLDER_AGENTS_FILE = "AGENTS.md"

export const workingFolderAgentsFile = (
  branch: string,
  subfolders: ReadonlyArray<{ readonly name: string; readonly repository: string }>,
) =>
  [
    "# Working folder",
    "",
    `This folder is not a git repository. Each subfolder is a git worktree of one project, on the branch \`${branch}\`, created from the project's default branch:`,
    "",
    ...subfolders.map(({ name, repository }) => `- \`${name}\`: worktree of \`${repository}\``),
    "",
  ].join("\n")

// Holds every working folder of the workspace.
export const workspaceFolderPath = (root: string, workspaceName: string) =>
  `${root.replace(/\/+$/, "")}/${workspaceName}`

export const workingFolderPath = (root: string, workspaceName: string, branch: string) =>
  `${workspaceFolderPath(root, workspaceName)}/${branch.replaceAll("/", "-")}`

export interface WorkingFolderWorktree {
  readonly repository: string
  readonly path: string
  readonly branch: string | null
}

export interface WorkingFolder {
  readonly path: string
  // The branch every worktree is on; null when they differ or one is detached.
  readonly branch: string | null
  readonly worktrees: readonly WorkingFolderWorktree[]
}

const sortedLines = (text: string) => text.split("\n").toSorted().join("\n")

// The folder is named after the branch it was created on, which the agent may have renamed since.
const createdOnBranch = (path: string) => nameOf(path).replace(/^ivin-/, "ivin/")

export const isUneditedAgentsFile = (text: string, { path, branch, worktrees }: WorkingFolder) =>
  branch !== null &&
  // The workspace's folders may have been reordered since the file was written.
  sortedLines(text) ===
    sortedLines(
      workingFolderAgentsFile(
        createdOnBranch(path),
        worktrees.map((w) => ({ name: w.path.slice(path.length + 1), repository: w.repository })),
      ),
    )

// The working folders under `workspaceFolder` (`<root>/<workspace name>`), from each repository's
// linked worktrees, sorted by path.
export const workingFoldersOf = (
  workspaceFolder: string,
  worktrees: readonly WorkingFolderWorktree[],
): WorkingFolder[] => {
  const prefix = `${workspaceFolder.replace(/\/+$/, "")}/`
  const byFolder = new Map<string, WorkingFolderWorktree[]>()
  for (const worktree of worktrees) {
    if (!worktree.path.startsWith(prefix)) continue
    const [name, sub] = worktree.path.slice(prefix.length).split("/")
    if (!name || !sub) continue
    const path = `${prefix}${name}`
    byFolder.set(path, [...(byFolder.get(path) ?? []), worktree])
  }
  return [...byFolder.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, inside]) => {
      const [first] = inside
      const shared = inside.every((w) => w.branch === first?.branch)
        ? (first?.branch ?? null)
        : null
      return { path, branch: shared, worktrees: inside }
    })
}
