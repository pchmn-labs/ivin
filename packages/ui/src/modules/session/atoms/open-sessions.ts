import type { Project } from "@ivin/contracts/project"
import type { Session } from "@ivin/contracts/session"
import { Atom, type AsyncResult } from "effect/reactivity"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { sessionsOf } from "./list-sessions.ts"

export interface OpenSessionList {
  readonly project: Project
  readonly sessions: ReadonlyArray<Session>
  readonly status: AsyncResult.AsyncResult<unknown, unknown> | undefined
  readonly archiving: ReadonlyArray<string>
  readonly loaded: boolean
}

export const openSessionListsAtom = Atom.readable((get): ReadonlyArray<OpenSessionList> =>
  get(projectsAtom.value).projects.map((project) => {
    const list = sessionsOf(project.path)
    return {
      project,
      sessions: get(list.items),
      status: get(list.status),
      archiving: get(list.archiving),
      loaded: get(list.loaded),
    }
  }),
)

export const openSessionsAtom = Atom.readable((get) =>
  get(openSessionListsAtom).flatMap((list) => list.sessions),
)

export const openSessionOf = Atom.family((sessionId: string) =>
  Atom.readable((get) => get(openSessionsAtom).find((s) => s.id === sessionId)),
)

export const workingFolderOf = Atom.family((sessionId: string) =>
  Atom.readable((get) => get(openSessionOf(sessionId))?.workingFolder),
)

export const projectPathOf = Atom.family((sessionId: string) =>
  Atom.readable((get) => get(openSessionOf(sessionId))?.projectPath),
)

export const backgroundTasksOf = Atom.family((sessionId: string) =>
  Atom.readable((get) => get(openSessionOf(sessionId))?.backgroundTasks),
)
