import type { SessionMessage } from "@ivin/contracts/transcript"
import type { SessionMessage as PluginSessionMessage } from "@ivin/plugin-api/ui"
import { messageLine } from "./message-line.ts"

export const shownSessionMessage = ({
  id,
  at,
  direction,
  text,
}: SessionMessage): PluginSessionMessage => ({ id, at, direction, text, line: messageLine(text) })
