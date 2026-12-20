import { defaultSettings, type Settings, type UserSettings } from "@ivin/contracts/setting"

export type MessageActions = Settings["transcript"]["messageActions"]

export const setMessageActions = (
  server: { readonly setUserSettings: (state: UserSettings) => void },
  messageActions: MessageActions,
) =>
  server.setUserSettings({
    settings: { ...defaultSettings, transcript: { ...defaultSettings.transcript, messageActions } },
    problem: null,
  })
