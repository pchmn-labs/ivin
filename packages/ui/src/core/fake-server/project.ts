import { Effect } from "effect"
import { noProjectDefaults, type ProjectDefaults } from "@ivin/contracts/harness"
import {
  ProjectNotFound,
  ProjectNotTrusted,
  type OpenProjects,
  type ProjectIcon,
  type ProjectIconChange,
} from "@ivin/contracts/project"
import type { FakeState, RpcHandlers } from "./state.ts"

export const makeProject = (state: FakeState) => {
  const { selectedTab, tick, projectOr } = state
  const projectDefaults = new Map<string, ProjectDefaults>()
  const untrustedProjects = new Set<string>()
  const workspaceFolders = new Map<string, ReadonlyArray<string>>()
  const openProjects = (): OpenProjects => ({
    projects: [...state.projects],
    selectedPath: state.selectedPath,
  })
  const handlers = {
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
        if (!state.projects.some((p) => p.path === path)) {
          state.projects.push({
            path,
            name: path.split("/").at(-1)!,
            lastOpenedAt: tick(),
            folders: [path],
            workspace: false,
          })
        }
        state.selectedPath = path
        return openProjects()
      }),
    "project.setIcon": ({ path, change }: { path: string; change: ProjectIconChange }) =>
      Effect.suspend(() => {
        const index = state.projects.findIndex((p) => p.path === path)
        if (index < 0) return Effect.fail(new ProjectNotFound({ path }))
        const project = state.projects[index]!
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
        state.projects[index] = icon === undefined ? rest : { ...rest, icon }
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
        state.selectedPath = path
        return openProjects()
      }),
    "project.close": ({ path }: { path: string }) =>
      projectOr(path, () => {
        const index = state.projects.findIndex((p) => p.path === path)
        state.projects = state.projects.filter((p) => p.path !== path)
        state.tabs = state.tabs.filter((tab) => tab.projectPath !== path)
        selectedTab.delete(path)
        if (state.selectedPath === path)
          state.selectedPath = (state.projects[index] ?? state.projects[index - 1])?.path ?? null
        return openProjects()
      }),
  } satisfies Partial<RpcHandlers>
  return { handlers, controls: { projectDefaults, untrustedProjects, workspaceFolders } }
}
