import { folderHoldingProject, isWorkspaceFile } from "../../project/rules/workspace-file.ts"

export const APPS_FOLDER = ".ivin/apps"

const trimmed = (path: string) => (path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path)

export const isInside = (folder: string, root: string) => {
  const base = trimmed(root)
  const path = trimmed(folder)
  return path === base || path.startsWith(base === "/" ? "/" : `${base}/`)
}

export const projectAppsRoot = (project: string) =>
  `${trimmed(folderHoldingProject(project))}/${APPS_FOLDER}`

// Where a session's copies of the project's mini-apps sit. A workspace session outside a worktree
// works in the project's own folders, whose mini-apps sit next to the workspace file.
export const sessionAppsRoot = (session: {
  readonly projectPath: string
  readonly workingFolder: string
  readonly inWorktree: boolean
}) =>
  projectAppsRoot(
    isWorkspaceFile(session.projectPath) && !session.inWorktree
      ? session.projectPath
      : session.workingFolder,
  )

// The folder name of a project mini-app at `id`, null when `id` is not one of the project's.
export const projectAppDir = (project: string, id: string) => {
  const prefix = `${projectAppsRoot(project)}/`
  if (!id.startsWith(prefix)) return null
  const dir = id.slice(prefix.length)
  return dir === "" || dir.includes("/") ? null : dir
}

export interface Checkout {
  readonly project: string
  // The project's own folder, or a session's working folder of it.
  readonly root: string
  // Holds `root` itself and nothing under it.
  readonly exact?: boolean
}

// The deepest checkout holding `folder`.
export const checkoutOf = (folder: string, checkouts: ReadonlyArray<Checkout>) =>
  checkouts
    .filter(({ root, exact }) =>
      exact === true ? trimmed(folder) === trimmed(root) : isInside(folder, root),
    )
    .toSorted((a, b) => trimmed(b.root).length - trimmed(a.root).length)[0] ?? null

// Where a run of the project mini-app `id` may sit: `<checkout>/.ivin/apps/<dir>` for a checkout of the project.
export const isRunFolderOf = (
  project: string,
  id: string,
  folder: string,
  checkouts: ReadonlyArray<Checkout>,
) => {
  const dir = projectAppDir(project, id)
  if (dir === null) return false
  return checkouts.some(
    ({ project: owner, root }) =>
      owner === project && trimmed(folder) === `${projectAppsRoot(root)}/${dir}`,
  )
}

export const parentFolderOf = (folder: string) =>
  trimmed(folder).slice(0, trimmed(folder).lastIndexOf("/"))
