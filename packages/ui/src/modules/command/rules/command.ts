import type { CommandChoices } from "@ivin/plugin-api/ui"

export interface Command {
  readonly id: string
  readonly title: string
  readonly pluginId: string | null
  // A core command's area of the app, or the name of the plugin that registered it.
  readonly group: string
  readonly hideInPalette?: boolean
}

export interface CommandHandler {
  readonly commandId: string
  readonly run: () => unknown
  readonly pluginId: string | null
  // Null when the command has nothing to choose from right now.
  readonly choices?: () => CommandChoices | null
}
