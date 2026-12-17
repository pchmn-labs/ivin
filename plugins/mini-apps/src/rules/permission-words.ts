import type { MiniAppPermission } from "@ivin/plugin-api/ui"

const WORDS: Record<MiniAppPermission, string> = {
  notify: "Show a notification in ivin",
  "composer.propose": "Put a message in a session's composer, for you to send",
  "sessions.list": "Read this project's sessions and their status",
}

export const permissionWords = (permission: MiniAppPermission): string => WORDS[permission]
