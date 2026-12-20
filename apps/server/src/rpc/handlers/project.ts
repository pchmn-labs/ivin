import { ProjectRpcs } from "@ivin/contracts/project"
import { Effect } from "effect"
import { ProjectPluginUpdates } from "../../modules/plugin/usecases/project-plugin-updates.ts"
import { closeProject } from "../../modules/project/usecases/close-project.ts"
import { getProjectIconImage } from "../../modules/project/usecases/get-project-icon-image.ts"
import { listProjects } from "../../modules/project/usecases/list-projects.ts"
import { openProject } from "../../modules/project/usecases/open-project.ts"
import {
  getProjectDefaults,
  setProjectDefaults,
} from "../../modules/project/usecases/project-defaults.ts"
import { selectProject } from "../../modules/project/usecases/select-project.ts"
import { setProjectIcon } from "../../modules/project/usecases/set-project-icon.ts"

export const projectHandlers = ProjectRpcs.of({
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
})
