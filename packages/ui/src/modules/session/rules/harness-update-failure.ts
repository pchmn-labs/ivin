import type { HarnessVersion } from "@ivin/contracts/server"
import { HARNESSES } from "./harnesses.ts"

export const harnessUpdateFailure = ({ harness, failure, installed }: HarnessVersion) => {
  const { name } = HARNESSES[harness]
  switch (failure) {
    case "read":
      return `Could not read which version of ${name} is installed. Run it in a terminal to see why.`
    case "check":
      return `Could not find out whether ${name} has an update. Check your connection, then check again.`
    case "update":
      return `${name} was not updated. Try again, or update it from a terminal to see why.`
    case "unchanged":
      return `The update ended, but ${name} is still at ${installed}. Update it the way you installed it.`
    case null:
      return null
  }
}
