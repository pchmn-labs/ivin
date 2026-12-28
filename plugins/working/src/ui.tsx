import { useState, type ReactNode } from "react"
import {
  Button,
  Disclosure,
  ErrorMessage,
  ListRow,
  ListSection,
  HarnessMark,
  SessionMark,
  Stack,
  Text,
  defineUi,
  approvalSubject,
  useAnswerApproval,
  useOpenTab,
  usePendingApproval,
  usePendingQuestion,
  useProjects,
  useNow,
  useSelectedSessionId,
  useSessions,
  type ActionFailure,
  type Session,
  waitingTone,
} from "@ivin/plugin-api/ui"
import { workingFor } from "./rules/working-for.ts"
import { workingSessions } from "./rules/working-sessions.ts"

// Lines continued with a backslash are one shell line; past that, only the first line shows.
const commandLine = (command: string) => command.replace(/\s*\\\n\s*/g, " ").split("\n", 1)[0] ?? ""

// "[bg] Review the diff +2": the first task, and how many others run.
const backgroundLine = (tasks: Session["backgroundTasks"]) =>
  tasks.length === 0
    ? undefined
    : `[bg] ${tasks[0]!.description}${tasks.length > 1 ? ` +${tasks.length - 1}` : ""}`

function Detail({
  harness,
  project,
  text,
  testId,
  mono = false,
}: {
  harness: Session["harness"]
  project: string
  text: ReactNode
  testId?: string
  mono?: boolean
}) {
  return (
    <Stack as="span" direction="row" gap={1} align="center">
      <Text visuallyHidden>{project}</Text>
      <HarnessMark harness={harness} size={12} />
      <Stack as="span" grow>
        <Text
          size="xs"
          tone="muted"
          mono={mono}
          truncate
          {...(testId !== undefined && { "data-testid": testId })}
        >
          {text}
        </Text>
      </Stack>
    </Stack>
  )
}

function WaitingRow({ session, project }: { session: Session; project: string }) {
  const openTab = useOpenTab()
  const answer = useAnswerApproval(session.id)
  const pending = usePendingApproval(session.id)
  const question = usePendingQuestion(session.id)?.questions[0]?.question
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<(ActionFailure & { allow: boolean }) | null>(null)
  const command = pending === undefined ? undefined : approvalSubject(pending)
  // A plugin's title is prose, not a command.
  const mono = pending?.asked === undefined
  // A plugin may offer no choice on one side; the button for that side then has nothing to pick.
  const canAllow = pending?.asked?.choices.some(({ deny }) => deny !== true) ?? true
  const canDeny = pending?.asked?.choices.some(({ deny }) => deny === true) ?? true

  const respond = (allow: boolean) => {
    if (pending === undefined || sending) return
    setSending(true)
    setFailure(null)
    void answer({ requestId: pending.requestId, allow }).then((failed) => {
      setSending(false)
      if (failed !== undefined) setFailure({ allow, ...failed })
    })
  }

  return (
    <Stack as="li">
      <ListRow
        data-testid="working-session"
        attention={waitingTone([session])}
        onSelect={() => openTab(session.id)}
        leading={
          <SessionMark
            status={session.status}
            waitingFor={session.waitingFor}
            harness={session.harness}
            projectPath={session.projectPath}
          />
        }
        title={session.title}
        subtitle={
          command === undefined ? (
            <Detail
              harness={session.harness}
              project={project}
              text={question ?? "Needs you"}
              {...(question !== undefined && { testId: "working-question" })}
            />
          ) : (
            <Detail
              harness={session.harness}
              project={project}
              text={commandLine(command)}
              testId="working-command"
              mono={mono}
            />
          )
        }
        {...(command !== undefined && {
          tooltip: { text: command, label: "Approval needed", mono },
          below: (
            <Stack direction="column" gap={2} grow>
              <Stack direction="row" gap={1} align="center">
                <Stack as="span" grow />
                {canAllow && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={sending}
                    aria-label={`Allow: ${session.title}`}
                    onClick={() => respond(true)}
                  >
                    Allow
                  </Button>
                )}
                {canDeny && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={sending}
                    aria-label={`Deny: ${session.title}`}
                    onClick={() => respond(false)}
                  >
                    Deny
                  </Button>
                )}
              </Stack>
              {failure && (
                <ErrorMessage
                  message={failure.text}
                  {...(failure.retryable && { onRetry: () => respond(failure.allow) })}
                />
              )}
            </Stack>
          ),
        })}
      />
    </Stack>
  )
}

function WorkingFor({ since }: { since: number }) {
  return <>{workingFor(since, useNow(15_000))}</>
}

function RunningRow({ session, project }: { session: Session; project: string }) {
  const openTab = useOpenTab()
  return (
    <Stack as="li">
      <ListRow
        data-testid="working-session"
        onSelect={() => openTab(session.id)}
        leading={
          <SessionMark
            status={session.status}
            waitingFor={session.waitingFor}
            harness={session.harness}
            projectPath={session.projectPath}
            tasks={session.backgroundTasks}
          />
        }
        title={session.title}
        subtitle={
          session.status === "in_background" ? (
            <Detail
              harness={session.harness}
              project={project}
              text={backgroundLine(session.backgroundTasks) ?? "In background"}
              testId="working-background"
            />
          ) : (
            <Detail
              harness={session.harness}
              project={project}
              text={<WorkingFor since={session.statusChangedAt.epochMilliseconds} />}
            />
          )
        }
      />
    </Stack>
  )
}

function FinishedRow({ session, project }: { session: Session; project: string }) {
  const openTab = useOpenTab()
  return (
    <Stack as="li">
      <ListRow
        data-testid="working-session"
        onSelect={() => openTab(session.id)}
        leading={
          <SessionMark
            status={session.status}
            waitingFor={session.waitingFor}
            harness={session.harness}
            projectPath={session.projectPath}
            sessionId={session.id}
            unseen={session.unseen}
          />
        }
        title={session.title}
        subtitle={
          <Detail
            harness={session.harness}
            project={project}
            text={session.status === "failed" ? "Failed" : "Finished"}
          />
        }
      />
    </Stack>
  )
}

function Panel({
  needsYou,
  running,
  finished,
  projectNames,
}: {
  needsYou: ReadonlyArray<Session>
  running: ReadonlyArray<Session>
  finished: ReadonlyArray<Session>
  projectNames: ReadonlyMap<string, string>
}) {
  const project = (session: Session) => projectNames.get(session.projectPath) ?? ""
  return (
    <Disclosure
      data-testid="working-panel"
      variant="panel"
      defaultOpen
      summary={(open) => (
        <span>
          Working · <span>{needsYou.length + running.length + finished.length}</span>
          {!open && needsYou.length > 0 && (
            <Text size="xs" tone={waitingTone(needsYou) ?? "attention"}>
              {" "}
              · {needsYou.length} need{needsYou.length === 1 ? "s" : ""} you
            </Text>
          )}
        </span>
      )}
    >
      {needsYou.length > 0 && (
        <ListSection label="Needs you" count={needsYou.length} attention hideLabel>
          {needsYou.map((session) => (
            <WaitingRow key={session.id} session={session} project={project(session)} />
          ))}
        </ListSection>
      )}
      {running.length > 0 && (
        <ListSection label="Running" count={running.length} hideLabel>
          {running.map((session) => (
            <RunningRow key={session.id} session={session} project={project(session)} />
          ))}
        </ListSection>
      )}
      {finished.length > 0 && (
        <ListSection label="Finished" count={finished.length} hideLabel>
          {finished.map((session) => (
            <FinishedRow key={session.id} session={session} project={project(session)} />
          ))}
        </ListSection>
      )}
    </Disclosure>
  )
}

function WorkingPanel() {
  const { projects } = useProjects()
  const { needsYou, running, finished } = workingSessions(
    useSessions(),
    projects,
    useSelectedSessionId(),
  )
  if (needsYou.length + running.length + finished.length === 0) return null
  const projectNames = new Map(projects.map((project) => [project.path, project.name]))
  return (
    <Panel needsYou={needsYou} running={running} finished={finished} projectNames={projectNames} />
  )
}

export const activate = defineUi((ctx) => {
  ctx.slots.add("sidebar.bottom", WorkingPanel, { name: "panel" })
})
