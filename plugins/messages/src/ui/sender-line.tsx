import { Icon, Stack, Text, useOpenTab, useSessions } from "@ivin/plugin-api/ui"
import type { MessageSender } from "@ivin/plugin-api/ui"

const iconOf = { session: "robot", plugin: "puzzle-piece", miniApp: "app-window" } as const
const kindOf = { session: "session", plugin: "plugin", miniApp: "mini-app" } as const

export function SessionLink({ sessionId, title }: { sessionId: string; title: string }) {
  const openTab = useOpenTab()
  // The stored title is the one the session had when it sent; a renamed or deleted one keeps it.
  const live = useSessions().find((session) => session.id === sessionId)
  return (
    <button type="button" className="sender-session" onClick={() => openTab(sessionId)}>
      {live?.title || title}
    </button>
  )
}

export function SenderLine({ sender }: { sender: MessageSender }) {
  return (
    <Text as="div" size="xs" tone="faint" data-testid="message-sender">
      <Stack direction="row" gap={1} align="center">
        <Icon name={iconOf[sender._tag]} size={12} />
        <span>From {kindOf[sender._tag]}</span>
        <Text size="xs" tone="muted" truncate>
          {sender._tag === "session" ? (
            <SessionLink sessionId={sender.sessionId} title={sender.title} />
          ) : sender._tag === "plugin" ? (
            sender.pluginId
          ) : (
            sender.name
          )}
        </Text>
      </Stack>
    </Text>
  )
}
