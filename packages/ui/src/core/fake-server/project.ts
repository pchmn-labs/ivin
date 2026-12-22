import { DateTime, Effect } from "effect"
import { noProjectDefaults, type ProjectDefaults } from "@ivin/contracts/harness"
import {
  ProjectNotFound,
  ProjectNotOpen,
  ProjectNotTrusted,
  ProjectRpcs,
  type OpenProjects,
  type Project,
  type ProjectIcon,
  type ProjectIconChange,
} from "@ivin/contracts/project"
import { makeFakeClock, type FakeClock } from "./core.ts"

export type FakeProjectSeed =
  | string
  | (Pick<Project, "path" | "name" | "lastOpenedAt"> &
      Partial<Pick<Project, "folders" | "workspace">>)

export interface FakeProjectOptions {
  readonly project?: FakeProjectSeed
  readonly clock?: FakeClock
  readonly onClose?: (path: string) => void
}

const initialProjects = (seed: FakeProjectSeed | undefined): Array<Project> => {
  if (seed === undefined) return []
  if (typeof seed === "string") {
    return [
      {
        path: seed,
        name: seed.split("/").at(-1)!,
        lastOpenedAt: DateTime.makeUnsafe(0),
        folders: [seed],
        workspace: false,
      },
    ]
  }
  return [{ folders: [seed.path], workspace: false, ...seed }]
}

export const fakeProjectSlice = (options: FakeProjectOptions = {}) => {
  const clock = options.clock ?? makeFakeClock()
  let projects = initialProjects(options.project)
  let selectedPath: string | null = projects[0]?.path ?? null
  const projectDefaults = new Map<string, ProjectDefaults>()
  const untrustedProjects = new Set<string>()
  const workspaceFolders = new Map<string, ReadonlyArray<string>>()

  const openProjects = (): OpenProjects => ({
    projects: [...projects],
    selectedPath,
  })
  const hasProject = (path: string) => projects.some((p) => p.path === path)
  const projectOr = <A>(path: string, run: () => A) =>
    Effect.suspend(() =>
      hasProject(path) ? Effect.succeed(run()) : Effect.fail(new ProjectNotOpen({ path })),
    )

  const handlers = ProjectRpcs.of({
    "project.list": () => Effect.sync(openProjects),
    "project.open": ({ path, trust }: { path: string; trust?: boolean }) =>
      Effect.gen(function* () {
        if (untrustedProjects.has(path)) {
          if (!trust) {
            const folders = workspaceFolders.get(path)
            return yield* new ProjectNotTrusted(folders ? { path, folders } : { path })
          }
          untrustedProjects.delete(path)
        }
        if (!hasProject(path)) {
          projects.push({
            path,
            name: path.split("/").at(-1)!,
            lastOpenedAt: clock.tick(),
            folders: [path],
            workspace: false,
          })
        }
        selectedPath = path
        return openProjects()
      }),
    "project.setIcon": ({ path, change }: { path: string; change: ProjectIconChange }) =>
      Effect.suspend(() => {
        const index = projects.findIndex((p) => p.path === path)
        if (index < 0) return Effect.fail(new ProjectNotFound({ path }))
        const project = projects[index]!
        const { icon: current, ...rest } = project
        const kept = {
          ...(current?.seed !== undefined && { seed: current.seed }),
          ...(current?.hue !== undefined && { hue: current.hue }),
          ...(current?.image !== undefined && { image: current.image }),
        }
        const icon: ProjectIcon | undefined =
          change.kind === "reset"
            ? undefined
            : change.kind === "image"
              ? {
                  ...kept,
                  image:
                    change.file === undefined && kept.image !== undefined
                      ? kept.image
                      : { version: 1, mediaType: "image/png" },
                  shown: "image",
                }
              : {
                  ...kept,
                  ...(change.kind === "letter" && { shown: "letter" as const }),
                  ...(change.kind === "creature" &&
                    change.seed !== undefined && { seed: change.seed }),
                  ...(change.hue !== undefined && { hue: change.hue }),
                }
        projects[index] = icon === undefined ? rest : { ...rest, icon }
        return Effect.succeed(openProjects())
      }),
    "project.getIconImage": () =>
      Effect.succeed(
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
      ),
    "project.getDefaults": ({ path }: { path: string }) =>
      Effect.succeed(projectDefaults.get(path) ?? noProjectDefaults),
    "project.setDefaults": ({ path, defaults }: { path: string; defaults: ProjectDefaults }) =>
      Effect.sync(() => {
        projectDefaults.set(path, defaults)
        return defaults
      }),
    "project.select": ({ path }: { path: string }) =>
      projectOr(path, () => {
        selectedPath = path
        return openProjects()
      }),
    "project.close": ({ path }: { path: string }) =>
      projectOr(path, () => {
        const index = projects.findIndex((p) => p.path === path)
        projects = projects.filter((p) => p.path !== path)
        options.onClose?.(path)
        if (selectedPath === path)
          selectedPath = (projects[index] ?? projects[index - 1])?.path ?? null
        return openProjects()
      }),
  })

  return {
    group: ProjectRpcs,
    handlers,
    hasProject,
    controls: {
      // By project path, as `project.setDefaults` saved them.
      projectDefaults: projectDefaults as ReadonlyMap<string, ProjectDefaults>,
      // Folders `project.open` refuses until a call carries the user's trust.
      untrustedProjects,
      // The untrusted folders `project.open` reports for a workspace file in `untrustedProjects`.
      workspaceFolders,
      // Opens a project as the server would.
      openProject: (path: string) => void Effect.runSync(handlers["project.open"]({ path })),
    },
  }
}
