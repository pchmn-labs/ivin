import { RegistryContext, useAtomValue } from "@effect/atom-react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import { useContext, useEffect, useRef, useState, type KeyboardEvent } from "react"
import { IconButton } from "../../../core/components/button/button.tsx"
import type { IconName } from "../../../core/components/icon/icon.tsx"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { Menu } from "../../../core/components/menu/menu.tsx"
import { copyText, copyTextAndHtml } from "../../../shared/adapters/clipboard.ts"
import { readStoredImage } from "../../session/atoms/read-stored-image.ts"
import {
  transcriptActionsAtom,
  type TranscriptActionContribution,
} from "../../plugin/atoms/contributions.ts"
import { runTranscriptAction } from "../../plugin/atoms/run-transcript-action.ts"
import { copiedHtml, copiedText } from "../rules/message-parts.ts"
import "./message-actions.css"

type MessageItem = Extract<TranscriptItem, { type: "message" }>

const MAX_CONTROLS = 3
const COPIED_MS = 1500
const TIME_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })

// Resolves to how many images could not be read and were left out.
const copyMessage = async (sessionId: string, item: MessageItem): Promise<number> => {
  const text = copiedText(item.text, item.images)
  const kept = item.images.filter((image) => image.deleted !== true)
  if (kept.length === 0) {
    await copyText(text)
    return 0
  }
  const read = await Promise.all(
    kept.map((image) => Effect.runPromise(readStoredImage(sessionId, image))),
  )
  const base64 = new Map(
    kept.flatMap((image, index) => {
      const data = read[index]?.base64
      return data === undefined ? [] : [[image.id, data] as const]
    }),
  )
  await copyTextAndHtml(text, copiedHtml(item.text, item.images, base64))
  return kept.length - base64.size
}

const leftOutMessage = (count: number) =>
  count === 1
    ? "Copied without one image, which could not be read."
    : `Copied without ${count} images, which could not be read.`

interface Button {
  readonly title: string
  readonly icon: IconName
  readonly run: () => void
}

// An action's `usePressed` is a hook: a new key when plugins come or go keeps the hook order fixed per mount.
export function MessageActions({ sessionId, item }: { sessionId: string; item: MessageItem }) {
  const all = useAtomValue(transcriptActionsAtom)
  const contributions = all.filter(
    (contribution) =>
      contribution.action.on === "message" &&
      (contribution.action.role === undefined || contribution.action.role === item.role),
  )
  return (
    <MessageActionsRow
      key={contributions.map((contribution) => contribution.pluginId).join(" ")}
      sessionId={sessionId}
      item={item}
      contributions={contributions}
    />
  )
}

function MessageActionsRow({
  sessionId,
  item,
  contributions,
}: {
  sessionId: string
  item: MessageItem
  contributions: ReadonlyArray<TranscriptActionContribution>
}) {
  const registry = useContext(RegistryContext)
  const [copied, setCopied] = useState(false)
  const [active, setActive] = useState(0)
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  const buttons: ReadonlyArray<Button> = [
    {
      title: copied ? "Copied" : "Copy",
      icon: copied ? "check" : "copy",
      run: () =>
        void copyMessage(sessionId, item).then(
          (leftOut) => {
            setCopied(true)
            if (leftOut > 0) notify({ kind: "warning", message: leftOutMessage(leftOut) })
          },
          () => notify({ message: "Copy failed." }),
        ),
    },
    ...contributions.flatMap((contribution) => {
      const action = contribution.action
      if (action.on !== "message") return []
      const pressed = action.usePressed?.({ sessionId, item }) === true
      const shown = pressed && action.pressed !== undefined ? action.pressed : action
      return [
        {
          title: shown.title,
          icon: shown.icon,
          run: () =>
            runTranscriptAction(registry, contribution, {
              on: "message",
              message: { sessionId, item },
            }),
        },
      ]
    }),
  ]
  // The menu button takes the last of the controls, so a fourth action moves into it with the third.
  const fits = buttons.length <= MAX_CONTROLS
  const shown = fits ? buttons : buttons.slice(0, MAX_CONTROLS - 1)
  const rest = fits ? [] : buttons.slice(MAX_CONTROLS - 1)
  const stops = shown.length + (rest.length > 0 ? 1 : 0)
  const tabIndex = (index: number) => (index === Math.min(active, stops - 1) ? 0 : -1)

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, (at: number) => number> = {
      ArrowRight: (at) => (at + 1) % stops,
      ArrowLeft: (at) => (at - 1 + stops) % stops,
      Home: () => 0,
      End: () => stops - 1,
    }
    const move = keys[event.key]
    if (!move) return
    const all = [...(row.current?.querySelectorAll<HTMLElement>("button") ?? [])]
    const at = all.indexOf(document.activeElement as HTMLElement)
    if (at === -1) return
    event.preventDefault()
    const to = move(at)
    setActive(to)
    all[to]?.focus()
  }

  return (
    <div
      ref={row}
      className="iv-message-actions"
      role="toolbar"
      aria-label="Message actions"
      data-role={item.role}
      data-testid="message-actions"
      data-text-skip=""
      onKeyDown={onKeyDown}
      onFocus={(event) => {
        const at = [...event.currentTarget.querySelectorAll<HTMLElement>("button")].indexOf(
          event.target,
        )
        if (at !== -1) setActive(at)
      }}
    >
      {shown.map((button, index) => (
        <IconButton
          key={index}
          icon={button.icon}
          label={button.title}
          size="sm"
          onClick={button.run}
          tabIndex={tabIndex(index)}
        />
      ))}
      {rest.length > 0 && (
        <Menu
          align="end"
          trigger={
            <IconButton
              icon="ellipsis"
              label="More actions"
              size="sm"
              tabIndex={tabIndex(shown.length)}
            />
          }
          items={rest.map((button) => ({
            label: button.title,
            icon: button.icon,
            onSelect: button.run,
          }))}
        />
      )}
      <time className="iv-message-actions__time" dateTime={new Date(item.at).toISOString()}>
        {TIME_FORMAT.format(item.at)}
      </time>
    </div>
  )
}
