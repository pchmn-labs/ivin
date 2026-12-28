import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { sameSubView, subViewKey, type SubView } from "@ivin/contracts/tab"
import { Atom } from "effect/reactivity"
import { useRef, useState } from "react"
import { Button } from "@ivin/kit"
import { NotificationViewport } from "../../../core/components/notification/notification.tsx"
import { Stack } from "../../../core/components/stack/stack.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { useStartSession } from "../../session/hooks/use-start-session.ts"
import { sessionsOf } from "../../session/atoms/list-sessions.ts"
import { HARNESSES } from "../../session/rules/harnesses.ts"
import { SessionView } from "../../session/ui/session-view.tsx"
import { SessionHeader } from "../../session/ui/session-header.tsx"
import { subViewsOf } from "../atoms/list-sub-views.ts"
import { selectSessionTabAtom } from "../atoms/select-session-tab.ts"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import {
  caretAtEnd,
  firstMatch,
  focusWhenShown,
} from "../../../shared/adapters/focus-when-shown.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import { useMoveToCommand } from "../../view/hooks/use-move-to-command.ts"
import { SideColumn } from "./side-column.tsx"
import { SubViewCard } from "./sub-view-card.tsx"
import { ViewBody } from "../../view/ui/view-body.tsx"
import { useClosePage } from "../hooks/use-close-page.ts"
import "./tab-view.css"

const noSubViews = Atom.make(null)

// The message field, else what a composer without one offers, such as a working folder to pick.
const COMPOSER_TARGETS = [
  '.iv-composer [contenteditable="true"]',
  '.iv-composer input, .iv-composer button, .iv-composer [tabindex="0"]',
]

function SessionTab({ projectPath, sessionId }: { projectPath: string; sessionId: string }) {
  const session = useAtomValue(sessionsOf(projectPath).item(sessionId))
  const workingFolder = session?.workingFolder
  const subViews = useAtomValue(
    workingFolder === undefined ? noSubViews : subViewsOf(sessionId, workingFolder).value,
  )
  const fullWidth = subViews !== null && subViews.selected !== null && subViews.fullWidth
  const onSession = fullWidth && subViews.sessionTabSelected
  const chatHidden = fullWidth && !onSession
  useMoveToCommand()
  const selectSessionTab = useAtomSet(selectSessionTabAtom)
  const chat = useRef<HTMLDivElement>(null)
  const split = useRef<HTMLDivElement>(null)
  const focusComposer = () =>
    focusWhenShown(() => firstMatch(chat.current, COMPOSER_TARGETS), { onFocus: caretAtEnd })
  useCommandHandler("composer.focus", () => {
    if (chatHidden && workingFolder !== undefined) selectSessionTab({ sessionId, workingFolder })
    focusComposer()
  })
  const focusBesideColumn = () =>
    chatHidden
      ? focusWhenShown(() => firstMatch(split.current, ['[role="tab"][aria-selected="true"]']))
      : focusComposer()
  return (
    <>
      <div className="iv-tab-view__columns" data-link-session={sessionId}>
        <div
          ref={split}
          className="iv-tab-view__split"
          data-card={(subViews !== null && subViews.selected !== null) || undefined}
          data-full-width={fullWidth || undefined}
          data-on-session={onSession || undefined}
        >
          <div
            ref={chat}
            className="iv-tab-view__session"
            role={fullWidth ? "tabpanel" : undefined}
            aria-label={fullWidth ? "Session" : undefined}
            // Kept mounted under a file, so the chat keeps its scroll and its draft.
            inert={(fullWidth && !onSession) || undefined}
          >
            {!fullWidth && session !== undefined && <SessionHeader session={session} />}
            <SessionView
              projectPath={projectPath}
              sessionId={sessionId}
              notifications={!chatHidden}
              sideActions={fullWidth}
            />
          </div>
          {session !== undefined && (
            <SubViewCard
              sessionId={sessionId}
              workingFolder={session.workingFolder}
              harnessMark={HARNESSES[session.harness].mark}
            />
          )}
        </div>
        {workingFolder !== undefined && (
          <SideColumn
            key={workingFolder}
            sessionId={sessionId}
            workingFolder={workingFolder}
            focusBeside={focusBesideColumn}
          />
        )}
      </div>
      {chatHidden && (
        <div className="iv-tab-view__notifications">
          <NotificationViewport />
        </div>
      )}
    </>
  )
}

// A page stays mounted once shown, hidden while another tab is selected, so it comes back as it was.
function PageViews({
  projectPath,
  pages,
  selected,
}: {
  projectPath: string
  pages: ReadonlyArray<SubView>
  selected: SubView | null
}) {
  const [shown, setShown] = useState<ReadonlyArray<string>>([])
  const closePage = useClosePage(projectPath)
  const selectedKey = selected === null ? null : subViewKey(selected)
  if (selectedKey !== null && !shown.includes(selectedKey)) setShown([...shown, selectedKey])
  return pages
    .filter((page) => shown.includes(subViewKey(page)) || subViewKey(page) === selectedKey)
    .map((page) => {
      const on = selected !== null && sameSubView(page, selected)
      return (
        <div
          key={subViewKey(page)}
          className="iv-tab-view__page"
          role={on ? "tabpanel" : undefined}
          data-view-frame={on ? "page" : undefined}
          data-view-key={subViewKey(page)}
          data-selected={on || undefined}
          inert={!on || undefined}
        >
          <ViewBody
            sessionId={null}
            view={page}
            placement="page"
            close={() => void closePage(page)}
          />
        </div>
      )
    })
}

export function TabView({ projectPath }: { projectPath: string }) {
  const tabs = tabsOf(projectPath)
  const { tabs: bar, selectedSessionId, selectedPage } = useAtomValue(tabs.value)
  const loaded = useAtomValue(tabs.loaded)
  const startSession = useStartSession()
  const pages = bar.flatMap((tab) => (tab.kind === "page" ? [tab.page] : []))

  if (!loaded) return <div className="iv-tab-view" />

  const pageViews = pages.length > 0 && (
    <PageViews projectPath={projectPath} pages={pages} selected={selectedPage} />
  )

  if (selectedPage !== null) {
    return (
      <div className="iv-tab-view">
        {pageViews}
        <div className="iv-tab-view__notifications">
          <NotificationViewport />
        </div>
      </div>
    )
  }

  if (selectedSessionId === null) {
    return (
      <div className="iv-tab-view iv-tab-view--empty">
        {pageViews}
        <Stack align="center" gap={4}>
          <Text tone="muted">No session open</Text>
          <Button
            variant="primary"
            icon="new-session"
            onClick={() => void startSession(projectPath)}
          >
            New session
          </Button>
        </Stack>
        <div className="iv-tab-view__notifications">
          <NotificationViewport />
        </div>
      </div>
    )
  }

  return (
    <div className="iv-tab-view" role="tabpanel">
      {pageViews}
      <SessionTab key={selectedSessionId} projectPath={projectPath} sessionId={selectedSessionId} />
    </div>
  )
}
