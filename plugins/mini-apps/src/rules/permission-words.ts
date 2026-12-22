import type { MiniApp, MiniAppPermission } from "@ivin/plugin-api/ui"

const WORDS: Record<MiniAppPermission, string> = {
  "notify.show": "Show a notification in ivin",
  "composer.propose": "Put a message in a session's composer, for you to send",
  "sessions.read": "Read this project's sessions and their status",
  "sessions.send": "Send messages to this project's sessions",
  "sessions.create": "Start new sessions in this project",
  "tabs.read": "See which tabs open and close",
  "transcript.read": "Read the sessions' transcripts",
  "annotations.read": "Read annotations",
  "annotations.write": "Add and remove its own annotations",
  "approvals.request": "Ask you to approve an action in a session",
  "methods.call": "Call plugins' methods and run mini-apps' commands",
}

// A protected method shows as its id alone when the plugin that describes it is missing.
export const declaredPermissions = ({
  permissions,
  methods,
  methodDescriptions = {},
}: Pick<MiniApp, "permissions" | "methods" | "methodDescriptions">) => [
  ...permissions.map((id) => ({ id: id as string, words: WORDS[id] })),
  ...methods.map((id) => ({
    id,
    words: Object.hasOwn(methodDescriptions, id) ? methodDescriptions[id]! : id,
  })),
]
