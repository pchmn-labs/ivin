import { defaultSettings, type Settings } from "@ivin/contracts/setting"
import type { makeFakeServer } from "../../../core/fake-server-client.ts"

export type MessageActions = Settings["transcript"]["messageActions"]

export const setMessageActions = (
  server: ReturnType<typeof makeFakeServer>,
  messageActions: MessageActions,
) =>
  server.setUserSettings({
    settings: { ...defaultSettings, transcript: { ...defaultSettings.transcript, messageActions } },
    problem: null,
  })
