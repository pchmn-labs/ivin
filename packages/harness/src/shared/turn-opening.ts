import type { HarnessOutput } from "@ivin/contracts/transcript"
import type { TurnRef } from "./harness-provider.ts"

// Fed the agent's outputs as it emits them, ahead of the server, which reads them later.
export const makeTurnOpening = () => {
  let opening: string | null = null
  // The last message read when the agent opened the current turn itself.
  let after: string | null = null
  let lastRead: string | null = null
  let inTurn = false
  let opened = false
  const read = new Set<string>()
  return {
    observe: (output: HarnessOutput) => {
      if (output.type === "message_read") {
        read.add(output.messageId)
        // The first message read opens the turn, even after its running status; the server takes the next ones as steers.
        if (!opened) {
          opening = output.messageId
          opened = true
        }
        lastRead = output.messageId
      }
      const opensTurn =
        output.type === "compaction_started" ||
        (output.type === "status" && output.status === "running")
      if (opensTurn && !inTurn && !opened) {
        opening = null
        after = lastRead
      }
      if (output.type === "compaction_started") inTurn = true
      if (output.type === "status") {
        inTurn = output.status === "running"
        if (!inTurn) opened = false
      }
    },
    // False once the agent has started a turn after the one named.
    stops: (turn: TurnRef) =>
      "openedBy" in turn
        ? turn.openedBy === opening || !read.has(turn.openedBy)
        : opening === null && after === turn.after,
  }
}
