import { waitingTone } from "@ivin/plugin-api/ui"
import { Atom } from "effect/reactivity"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { projectsAtom } from "./list-projects.ts"

// By project path: the sessions waiting on the user.
export const waitingCountsAtom = Atom.readable((get) =>
  Object.fromEntries(
    get(projectsAtom.value).projects.map((project) => {
      const waiting = get(sessionsOf(project.path).items).filter(
        (session) => session.status === "waiting",
      ).length
      return [project.path, waiting]
    }),
  ),
)

// By project path: the colour of the sign that stands for its waiting sessions.
export const waitingTonesAtom = Atom.readable((get) =>
  Object.fromEntries(
    get(projectsAtom.value).projects.map((project) => [
      project.path,
      waitingTone(get(sessionsOf(project.path).items)),
    ]),
  ),
)
