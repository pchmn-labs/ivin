import { PreviewCard } from "@base-ui/react/preview-card"
import { useAtomValue } from "@effect/atom-react"
import { AsyncResult } from "effect/reactivity"
import type { Session } from "@ivin/plugin-api/ui"
import { Slot } from "../../../app/slot-renderer.tsx"
import { HarnessMark } from "../../../core/components/harness-mark/harness-mark.tsx"
import { Icon, RelativeTime } from "@ivin/kit"
import { runOptionsOf } from "../../server/atoms/list-harnesses.ts"
import { openSessionOf } from "../atoms/open-sessions.ts"
import { HARNESSES } from "../rules/harnesses.ts"
import { homeRelative } from "../rules/home-relative.ts"
import { shownRunOptions } from "../rules/run-options.ts"
import type { Place } from "./session-card.tsx"

function Summary({ session }: { session: Session }) {
  const offered = AsyncResult.getOrElse(useAtomValue(runOptionsOf(session.harness)), () => null)
  const folder = homeRelative(session.workingFolder)
  return (
    <div className="iv-session-card__summary">
      <div className="iv-session-card__run-options">
        <HarnessMark mark={HARNESSES[session.harness].mark} size={14} />
        <span>
          {shownRunOptions(offered, session)
            .map(({ name }) => name)
            .join(" · ")}
        </span>
        <span className="iv-session-card__age">
          <RelativeTime at={session.lastActivityAt} />
        </span>
      </div>
      <div className="iv-session-card__title">{session.title}</div>
      <div className="iv-session-card__facts">
        {session.branch !== null && (
          <div className="iv-session-card__fact" title={session.branch}>
            <Icon name="git-branch" size={14} />
            <span className="iv-session-card__path">{session.branch}</span>
          </div>
        )}
        <div className="iv-session-card__fact" title={session.workingFolder}>
          <Icon name={session.inWorktree ? "worktree" : "folder"} size={14} />
          <span className="iv-session-card__path iv-session-card__path--tail">
            <span>{folder}</span>
          </span>
        </div>
      </div>
    </div>
  )
}

function Sections({ sessionId }: { sessionId: string }) {
  const session = useAtomValue(openSessionOf(sessionId))
  if (session === undefined) return null
  return (
    <div className="iv-session-card__sections" data-link-session={sessionId}>
      <Summary session={session} />
      <Slot slot="session.card" props={{ session }} />
    </div>
  )
}

export default function SessionCardParts({
  place,
  payload,
}: {
  place: Place
  payload: string | undefined
}) {
  return (
    <PreviewCard.Portal>
      <PreviewCard.Positioner
        className="iv-session-card__positioner"
        side={place === "row" ? "right" : "bottom"}
        align="start"
        sideOffset={place === "row" ? 10 : 6}
        collisionPadding={8}
      >
        <PreviewCard.Popup className="iv-session-card" data-testid="session-card">
          <PreviewCard.Viewport className="iv-session-card__viewport">
            {payload === undefined ? null : <Sections sessionId={payload} />}
          </PreviewCard.Viewport>
        </PreviewCard.Popup>
      </PreviewCard.Positioner>
    </PreviewCard.Portal>
  )
}
