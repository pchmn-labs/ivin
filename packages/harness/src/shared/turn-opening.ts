import type { HarnessOutput } from "@ivin/contracts/transcript"

// Fed the agent's outputs as it emits them, ahead of the server, which reads them later.
export const makeTurnOpening = () => {
  let opening: string | null = null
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
      }
      if (output.type === "status") {
        if (output.status === "running" && !inTurn && !opened) opening = null
        inTurn = output.status === "running"
        if (!inTurn) opened = false
      }
    },
    // False once the agent has read the message and started a turn after it.
    stops: (messageId: string | null) =>
      messageId === null || messageId === opening || !read.has(messageId),
  }
}
