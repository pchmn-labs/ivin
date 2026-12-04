import { Atom } from "effect/reactivity"
import { rereadOnChange } from "./reread-on-change.ts"

const family = Atom.family((key: string) => {
  const [sessionId = "", folder = ""] = key.split("\n")
  return rereadOnChange(sessionId, folder, (client) =>
    client["file.gitStatus"]({ sessionId, folder }),
  )
})

export const gitStatusOf = (sessionId: string, workingFolder: string) =>
  family(`${sessionId}\n${workingFolder}`)
