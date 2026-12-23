import { useEffect, useRef, useState } from "react"
import {
  ActionSheet,
  Block,
  Button,
  Checkbox,
  ComposerFrame,
  ErrorMessage,
  IconButton,
  MessageField,
  PickWorkingFolder,
  RunOptionsMenu,
  SessionLocationPicker,
  Slot,
  Stack,
  Text,
  Tooltip,
  defineUi,
  statusLabel,
  useCommandHandler,
  useDraft,
  useInterruptSession,
  useKeyHint,
  useOfferedRunOptions,
  useSendMessage,
  useTellParent,
  useFirstMessageFailure,
  useRecallMessage,
  useSendNow,
  useWithdrawMessage,
  useTakeUnreadMessages,
  useSession,
  useSetRunOptions,
  useHarnesses,
  useSetHarness,
  useSettings,
  type ActionFailure,
  type Draft,
  type ErrorMessageProps,
  type MessageFieldHandle,
  type RunOptions,
  type RunOptionsMenuState,
  type Session,
} from "@ivin/plugin-api/ui"
import { useCommandCompletion } from "./hooks/use-command-completion.tsx"
import { useFileCompletion } from "./hooks/use-file-completion.tsx"
import { useUnsentMessage } from "./hooks/use-unsent-message.ts"
import { pendingText } from "./rules/draft.ts"
import { changedRunOption, goBackLabel, relaunchFailureText } from "./rules/relaunch-failure.ts"

function PendingSheet({ session }: { session: Session }) {
  const { sendNow, failure } = useSendNow(session.id)
  const { withdraw, failure: withdrawFailure } = useWithdrawMessage(session.id)
  const pending = session.pendingMessages
  useCommandHandler("session.sendNow", sendNow, pending.length > 0)
  const sendNowHint = useKeyHint("Stops this turn and sends your messages", "session.sendNow")
  const interruptHint = useKeyHint("Interrupt", "session.interrupt")
  if (pending.length === 0) return null
  return (
    <>
      <ActionSheet
        icon="clock"
        title={
          pending.length === 1
            ? "Sent to the agent"
            : `${pending.length} messages sent to the agent`
        }
        note={`Read once the agent's current tool call or turn ends. ${interruptHint} puts ${pending.length === 1 ? "it" : "them"} back here.`}
        actions={
          <Tooltip content={sendNowHint}>
            <Button variant="ghost" size="sm" onClick={sendNow}>
              Send now
            </Button>
          </Tooltip>
        }
        data-testid="composer-pending"
      >
        <Stack as="ul" gap={2}>
          {pending.map((message) => (
            <Stack as="li" key={message.id}>
              <Block
                tone="bubble"
                action={
                  <IconButton
                    icon="pencil"
                    label="Edit"
                    size="sm"
                    onClick={() => withdraw(message.id)}
                  />
                }
              >
                <Text size="sm" truncate title={pendingText(message)}>
                  {pendingText(message)}
                </Text>
              </Block>
            </Stack>
          ))}
        </Stack>
      </ActionSheet>
      {failure && <ErrorMessage {...failure} />}
      {withdrawFailure && <ErrorMessage {...withdrawFailure} />}
    </>
  )
}

function ChildSheet({ sessionId, parentId }: { sessionId: string; parentId: string }) {
  const parent = useSession(parentId)
  const [tellParent, setTellParent] = useTellParent(sessionId)
  return (
    <ActionSheet
      icon="chats"
      title={parent === undefined ? "Child session" : `Child session of “${parent.title}”`}
      {...(parent === undefined && {
        note: "Its parent session was archived or deleted, so it is not told when this one is done.",
      })}
      data-testid="composer-child"
    >
      {parent !== undefined && (
        <Checkbox
          label="Tell the parent session when done"
          checked={tellParent}
          onChange={setTellParent}
        />
      )}
    </ActionSheet>
  )
}

function Composer({ sessionId }: { sessionId: string }) {
  const [draft, setDraft] = useDraft(sessionId)
  const text = draft.text
  const field = useRef<MessageFieldHandle>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const { send, failure } = useSendMessage(sessionId)
  useTakeUnreadMessages(sessionId)
  const interrupt = useInterruptSession(sessionId)
  const session = useSession(sessionId)
  const { agents } = useSettings()
  const running =
    session?.status === "working" ||
    session?.status === "waiting" ||
    session?.status === "in_background"
  const preparing = session?.status === "preparing_worktree"
  const setRunOptions = useSetRunOptions(sessionId)
  const offered = useOfferedRunOptions(sessionId)
  const harnesses = useHarnesses()
  const setHarness = useSetHarness(sessionId)
  const [switchingHarness, setSwitchingHarness] = useState(false)
  const switchRun = useRef(0)
  const [harnessFailure, setHarnessFailure] = useState<
    (ActionFailure & { harness: Session["harness"] }) | null
  >(null)
  const [optionsFailure, setOptionsFailure] = useState<
    (ActionFailure & { options: Partial<RunOptions> }) | null
  >(null)
  const relaunchFailure = session?.relaunchFailure ?? null
  const relaunchMessage = useUnsentMessage(
    `relaunch:${sessionId}`,
    relaunchFailure,
    draft,
    setDraft,
  )
  const firstMessageFailure = useFirstMessageFailure(sessionId)
  const firstMessage = useUnsentMessage(
    `first-message:${sessionId}`,
    firstMessageFailure,
    draft,
    setDraft,
  )
  const [menu, setMenu] = useState<RunOptionsMenuState>({ open: false, start: "model" })

  const sessionLoaded = session !== undefined
  useEffect(() => {
    // The approval sheet takes the focus, and a tab or an alert's button reached by the keyboard keeps it.
    if (!sessionLoaded || session.status === "waiting") return
    if (
      document.activeElement?.matches('[role="tab"]:focus-visible, [role="alert"] :focus-visible')
    )
      return
    field.current?.focus()
  }, [sessionLoaded])

  const changeRunOptions = (options: Partial<RunOptions>) => {
    setOptionsFailure(null)
    void setRunOptions(options).then((failed) => {
      if (failed !== undefined) setOptionsFailure({ options, ...failed })
    })
  }

  const changeHarness = (harness: Session["harness"]) => {
    setHarnessFailure(null)
    const run = ++switchRun.current
    setSwitchingHarness(true)
    void setHarness(harness).then((failed) => {
      if (switchRun.current === run) setSwitchingHarness(false)
      if (failed !== undefined) setHarnessFailure({ harness, ...failed })
    })
  }

  const sendDraft = (sent: Draft) => {
    if (preparing) return
    setRefusal(null)
    send(sent)
  }
  const submit = () => {
    if (text.trim() !== "") sendDraft(draft)
  }

  useCommandHandler("composer.send", submit)
  const { recall, recalling, failure: recallFailure } = useRecallMessage(sessionId)
  useCommandHandler(
    "composer.previousMessage",
    () => recall("older"),
    // A recalled message keeps the arrows for the list until the user changes it.
    () => recalling || field.current?.caretOnLine("first") === true,
  )
  useCommandHandler("composer.nextMessage", () => recall("newer"), recalling)
  useCommandHandler("composer.attachFiles", () => field.current?.attachFiles())
  const attachHint = useKeyHint("Attach files", "composer.attachFiles")
  const sendHint = useKeyHint("Send", "composer.send")
  const interruptHint = useKeyHint("Interrupt", "session.interrupt")

  const isEmptyComposer = (target: EventTarget | null) =>
    text === "" && field.current?.holds(target) === true

  const optionsError: ErrorMessageProps | null = optionsFailure && {
    message: optionsFailure.text,
    ...(optionsFailure.retryable && {
      onRetry: () => changeRunOptions(optionsFailure.options),
    }),
  }
  const harnessError: ErrorMessageProps | null = harnessFailure && {
    message: harnessFailure.text,
    ...(harnessFailure.retryable && { onRetry: () => changeHarness(harnessFailure.harness) }),
  }
  const shown: ErrorMessageProps | null =
    failure ??
    recallFailure ??
    (refusal !== null ? { message: refusal } : (optionsError ?? harnessError))
  const alert = shown && <ErrorMessage {...shown} />
  const status = <Slot slot="composer.status" props={{ sessionId }} />
  const location = session && <SessionLocationPicker session={session} />

  // The server refuses a pick while the session is busy.
  if (session?.workingFolderDeleted && !running && !preparing) {
    // Outside the composer's keybinding area, so Enter picks the folder rather than sending.
    return (
      <ComposerFrame alert={alert} location={location} status={status}>
        <PickWorkingFolder session={session} />
      </ComposerFrame>
    )
  }

  const relaunchSheet = session && relaunchFailure && (
    <ActionSheet
      tone="danger"
      icon="circle-alert"
      title={relaunchFailureText(offered, session, relaunchFailure.previous)}
      note={relaunchMessage.note}
      actions={
        <>
          {!relaunchMessage.inField && (
            <Button variant="ghost" size="sm" onClick={relaunchMessage.copy}>
              Copy message
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              setMenu({ open: true, start: changedRunOption(session, relaunchFailure.previous) })
            }
          >
            Pick another
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => changeRunOptions(relaunchFailure.previous)}
          >
            {goBackLabel(offered, session, relaunchFailure.previous)}
          </Button>
        </>
      }
      data-testid="composer-relaunch-failure"
    >
      {!relaunchMessage.inField && (
        <Text as="p" size="xs" tone="muted" lines={3}>
          {relaunchFailure.message}
        </Text>
      )}
      {relaunchFailure.error !== null && (
        <Text as="p" size="xs" tone="muted" mono lines={3}>
          {relaunchFailure.error}
        </Text>
      )}
    </ActionSheet>
  )

  const firstMessageSheet = firstMessageFailure && (
    <ActionSheet
      tone="danger"
      icon="circle-alert"
      title={firstMessageFailure.text}
      note={firstMessage.note}
      {...(!firstMessage.inField && {
        actions: (
          <Button variant="ghost" size="sm" onClick={firstMessage.copy}>
            Copy message
          </Button>
        ),
      })}
      data-testid="composer-first-message-failure"
    >
      {!firstMessage.inField && (
        <Text as="p" size="xs" tone="muted" lines={3}>
          {firstMessageFailure.message}
        </Text>
      )}
    </ActionSheet>
  )

  return (
    <ComposerFrame
      area="composer"
      alert={alert}
      sheets={
        session && (
          <>
            <Slot slot="composer.above" props={{ session, isEmptyComposer }} />
            {session.parentSessionId !== null && !session.started && !preparing && (
              <ChildSheet sessionId={sessionId} parentId={session.parentSessionId} />
            )}
            <PendingSheet session={session} />
            {relaunchSheet}
            {firstMessageSheet}
          </>
        )
      }
      location={location}
      status={status}
      {...(session !== undefined && { announce: statusLabel(session.status) })}
    >
      <MessageField
        ref={field}
        sessionId={sessionId}
        label="Message"
        placeholder="Ask the agent, attach files, /skills, @files"
        suggestion={agents.promptSuggestions ? (session?.promptSuggestion ?? null) : null}
        draft={draft}
        onDraftChange={setDraft}
        onRefusal={setRefusal}
        working={session?.status === "working"}
        footer={
          <Stack direction="row" align="end" justify="between" gap={2}>
            <Stack direction="row" align="center" gap={1}>
              <IconButton
                icon="plus"
                label="Attach files"
                tooltip={attachHint}
                size="sm"
                onClick={() => field.current?.attachFiles()}
              />
              {session && (
                <RunOptionsMenu
                  session={session}
                  harnesses={harnesses}
                  onHarnessChange={changeHarness}
                  switching={switchingHarness}
                  offered={offered}
                  previous={relaunchFailure?.previous ?? null}
                  state={menu}
                  onStateChange={setMenu}
                  onChange={changeRunOptions}
                />
              )}
            </Stack>
            {running && text.trim() === "" ? (
              <IconButton
                icon="stop"
                label="Interrupt"
                tooltip={interruptHint}
                variant="secondary"
                onClick={interrupt}
              />
            ) : (
              <IconButton
                icon="send"
                label="Send"
                tooltip={sendHint}
                variant="primary"
                disabled={text.trim() === "" || preparing}
                onClick={submit}
              />
            )}
          </Stack>
        }
      />
    </ComposerFrame>
  )
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("session.composer", Composer, { name: "composer" })
  ctx.completions.add(useCommandCompletion)
  ctx.completions.add(useFileCompletion)
})
