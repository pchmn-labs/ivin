import { CodeBlock, ErrorMessage, RelativeTime } from "@ivin/kit"
import type { IssueAnnotationData, PrAnnotationData } from "@ivin/contracts/annotation"
import type { WorktreeState } from "@ivin/contracts/worktree"
import { DateTime, Option } from "effect"
import { ReferenceSummary } from "../../../core/components/reference-chip/reference-summary.tsx"
import { issueLook, linkCard, type LinkLook, pullRequestLook } from "../rules/link-look.ts"
import type { KeptMessage } from "../rules/kept-message.ts"
import {
  baseName,
  folderIn,
  isRead,
  type ListedWorktree,
  nameOf,
  plural,
  reasonOf,
} from "../rules/worktree-row.ts"

const SESSIONS_SHOWN = 3

function Sessions({ sessions }: Pick<WorktreeState, "sessions">) {
  if (sessions.length === 0) return <dd data-none="true">None</dd>
  return (
    <dd>
      {sessions.slice(0, SESSIONS_SHOWN).map((session) => (
        <div key={session.id}>
          {session.title}
          <span className="iv-worktree-detail__faint">
            {` · ${session.working ? "working" : session.tabOpen ? "tab open" : "no tab"}`}
          </span>
        </div>
      ))}
      {sessions.length > SESSIONS_SHOWN && (
        <div className="iv-worktree-detail__faint">
          and {plural(sessions.length - SESSIONS_SHOWN, "other session")}
        </div>
      )}
    </dd>
  )
}

function Facts({ worktree }: { worktree: WorktreeState }) {
  const { loss, base, commitsNotInBase, repositories } = worktree
  return (
    <dl className="iv-worktree-detail__facts">
      {repositories !== undefined && (
        <>
          <dt>Worktrees</dt>
          <dd>
            {repositories.map(({ name, branch }) => (
              <div key={name}>
                {name}
                {worktree.branch === null && (
                  <span className="iv-worktree-detail__faint"> · {branch ?? "detached"}</span>
                )}
              </div>
            ))}
          </dd>
        </>
      )}
      <dt>Session</dt>
      <Sessions sessions={worktree.sessions} />
      <dt>Uncommitted</dt>
      <dd data-none={loss.uncommittedFiles === 0 || undefined}>
        {loss.uncommittedFiles > 0 ? plural(loss.uncommittedFiles, "file") : "Nothing"}
      </dd>
      <dt>{base === null ? "Commits" : `Not in ${baseName(base)}`}</dt>
      <dd data-none={(commitsNotInBase === 0 && loss.commits === 0) || undefined}>
        {commitsNotInBase === null
          ? "No origin to compare with"
          : commitsNotInBase === 0
            ? "Nothing"
            : plural(commitsNotInBase, "commit")}
        {worktree.merged && commitsNotInBase !== 0 && (
          <span className="iv-worktree-detail__faint"> · already merged</span>
        )}
        {loss.commits > 0 && <span> · {loss.commits} on no other branch</span>}
      </dd>
      <dt>Activity</dt>
      <dd>
        {worktree.lastActivityAt === null ? (
          "Unknown"
        ) : (
          <RelativeTime at={worktree.lastActivityAt} />
        )}
      </dd>
    </dl>
  )
}

function LinkCard({
  link,
  look,
}: {
  link: PrAnnotationData | IssueAnnotationData
  look: LinkLook
}) {
  const updatedAt = Option.getOrUndefined(DateTime.make(link.activityAt ?? ""))
  return (
    <ReferenceSummary
      icon={look.icon}
      tone={look.tone}
      card={{ ...linkCard(link, look), ...(updatedAt !== undefined && { updatedAt }) }}
      compact
    />
  )
}

export function WorktreeDetail({
  worktree,
  projectPath,
  kept,
}: {
  worktree: ListedWorktree
  projectPath: string
  kept: KeptMessage | null
}) {
  return (
    <section className="iv-worktree-detail" aria-label="Details">
      <div className="iv-worktree-detail__name">
        <span>{nameOf(worktree)}</span>
        <span className="iv-worktree-detail__folder">{folderIn(projectPath, worktree.path)}</span>
      </div>
      {kept !== null && <ErrorMessage message={kept.full} />}
      {kept !== null && kept.gitMessage !== null && <CodeBlock text={kept.gitMessage} />}
      {isRead(worktree) ? (
        <>
          <Facts worktree={worktree} />
          {worktree.pullRequests.map((pull) => (
            <LinkCard key={pull.url} link={pull} look={pullRequestLook(pull)} />
          ))}
          {worktree.issues.map((issue) => (
            <LinkCard key={issue.url} link={issue} look={issueLook(issue)} />
          ))}
          {worktree.use !== null && (
            <p className="iv-worktree-detail__note">
              {reasonOf(worktree)}: it cannot be deleted now.
            </p>
          )}
          {worktree.use === null && worktree.holdsSubmodules && (
            <p className="iv-worktree-detail__note">
              Deleting it would also delete the commits made in its submodules, which ivin does not
              check. Push them, then run git worktree remove --force on it yourself.
            </p>
          )}
          {worktree.canGo && (
            <p className="iv-worktree-detail__note">
              Deleting it loses no commit and no uncommitted file. Files git ignores go with it.
            </p>
          )}
        </>
      ) : (
        <p className="iv-worktree-detail__note">
          Git could not read this worktree, so what deleting it loses is unknown. Refresh to read it
          again.
        </p>
      )}
    </section>
  )
}
