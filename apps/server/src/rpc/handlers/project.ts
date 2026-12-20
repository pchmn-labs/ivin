import { ProjectRpcs } from "@ivin/contracts/project"
import { Effect, Layer } from "effect"
import { ProjectPluginUpdates } from "../../modules/plugin/usecases/project-plugin-updates.ts"
import { layerFsProjectIconFiles } from "../../modules/project/adapters/fs-project-icon-files.ts"
import { layerFsProjectTrust } from "../../modules/project/adapters/fs-project-trust.ts"
import { layerSqliteProjectStore } from "../../modules/project/adapters/sqlite-project-store.ts"
import { closeProject } from "../../modules/project/usecases/close-project.ts"
import { getProjectIconImage } from "../../modules/project/usecases/get-project-icon-image.ts"
import { listProjects } from "../../modules/project/usecases/list-projects.ts"
import { openProject } from "../../modules/project/usecases/open-project.ts"
import {
  getProjectDefaults,
  setProjectDefaults,
} from "../../modules/project/usecases/project-defaults.ts"
import { ProjectFileLists } from "../../modules/project/usecases/project-file-lists.ts"
import { ProjectTabs } from "../../modules/project/usecases/project-tabs.ts"
import { ProjectTerminals } from "../../modules/project/usecases/project-terminals.ts"
import { selectProject } from "../../modules/project/usecases/select-project.ts"
import { setProjectIcon } from "../../modules/project/usecases/set-project-icon.ts"
import { logFailures } from "./log-failures.ts"

export const layerProjectServices = Layer.mergeAll(
  layerFsProjectTrust,
  layerFsProjectIconFiles,
).pipe(Layer.provideMerge(layerSqliteProjectStore))

export const layerProjectNoopPorts = Layer.mergeAll(
  Layer.succeed(ProjectTabs)({ closeAll: () => Effect.void }),
  Layer.succeed(ProjectTerminals)({ closeAll: () => Effect.void }),
  Layer.succeed(ProjectFileLists)({ forget: () => Effect.void }),
)

export const layerProjectStandalone = Layer.mergeAll(layerProjectServices, layerProjectNoopPorts)

export const projectHandlers = ProjectRpcs.toLayer(
  logFailures(
    ProjectRpcs.of({
      // Which projects ship a project plugin follows the open projects.
      "project.open": ({ path, trust }) =>
        openProject(path, trust).pipe(
          Effect.tap(() => Effect.flatMap(ProjectPluginUpdates, (updates) => updates.publish)),
        ),
      "project.close": ({ path }) =>
        closeProject(path).pipe(
          Effect.tap(() => Effect.flatMap(ProjectPluginUpdates, (updates) => updates.publish)),
        ),
      "project.select": ({ path }) => selectProject(path),
      "project.list": () => listProjects,
      "project.setIcon": ({ path, change }) => setProjectIcon(path, change),
      "project.getIconImage": ({ path }) => getProjectIconImage(path),
      "project.getDefaults": ({ path }) => getProjectDefaults(path),
      "project.setDefaults": ({ path, defaults }) => setProjectDefaults(path, defaults),
    }),
  ),
)
