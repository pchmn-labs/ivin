import { Button, Dialog, Icon } from "@ivin/kit";
import type { ReactNode } from "react";
import {
  lossOf,
  plural,
  reasonOf,
  verdictOf,
  type Verdict,
  type Worktree,
} from "../src/prototype/model.ts";
import { IssueSummary, nameOf, PullSummary, PullTile } from "../src/prototype/parts.tsx";
import "../src/prototype/prototype.css";
import type { DialogModel } from "./use-dialog.ts";

const GROUPS: ReadonlyArray<{ verdict: Verdict; label: string }> = [
  { verdict: "canGo", label: "Can go" },
  { verdict: "decide", label: "Needs a decision" },
  { verdict: "inUse", label: "In use" },
];

export const lossLine = ({ chosen }: DialogModel) => {
  const files = chosen.reduce((sum, w) => sum + w.uncommitted, 0);
  const commits = chosen.reduce((sum, w) => sum + w.unpushed, 0);
  const parts = [
    ...(files > 0 ? [plural(files, "uncommitted file")] : []),
    ...(commits > 0 ? [plural(commits, "commit") + " on no other branch"] : []),
  ];
  return parts.length > 0 ? `Loses ${parts.join(" and ")}` : null;
};

export function Row({
  model,
  w,
  why,
  below,
}: {
  model: DialogModel;
  w: Worktree;
  why?: ReactNode;
  below?: ReactNode;
}) {
  const locked = verdictOf(w) === "inUse";
  return (
    <div
      className="wt-row"
      data-shown={w.id === model.detail?.id || undefined}
      onPointerEnter={() => model.show(w.id)}
      onFocus={() => model.show(w.id)}
    >
      <label className="proto-split__row" data-locked={locked || undefined}>
        <input
          type="checkbox"
          checked={!locked && model.checked.has(w.id)}
          disabled={locked || model.deleting}
          onChange={() => model.toggle(w.id)}
        />
        <span className="proto-sort__text">
          <span className="proto-mono proto-cut">{nameOf(w)}</span>
          <span className="proto-sort__why proto-cut">
            {why ?? (
              <span className={lossOf(w).length > 0 ? "proto-loss-text" : undefined}>
                {reasonOf(w)}
              </span>
            )}
          </span>
        </span>
        <span className="proto-split__end">
          {w.pull && <PullTile pull={w.pull} />}
          <span className="proto-faint proto-num proto-split__age">{w.activity}</span>
        </span>
      </label>
      {below}
    </div>
  );
}

export function Groups({
  model,
  skip,
  row,
}: {
  model: DialogModel;
  skip?: (w: Worktree) => boolean;
  row: (w: Worktree) => ReactNode;
}) {
  return GROUPS.map(({ verdict, label }) => {
    const rows = model.list.filter((w) => verdictOf(w) === verdict && !skip?.(w));
    if (rows.length === 0) return null;
    return (
      <section key={verdict}>
        <h2 className="proto-sort__label">
          {label} <span className="proto-faint">{rows.length}</span>
        </h2>
        {rows.map(row)}
      </section>
    );
  });
}

function Detail({ w, notice }: { w: Worktree; notice?: ReactNode }) {
  const verdict = verdictOf(w);
  return (
    <div className="proto-split__detail">
      <div className="proto-split__name">
        <span className="proto-mono">{nameOf(w)}</span>
        <span className="proto-faint proto-mono proto-small">.worktrees/{w.folder}</span>
      </div>
      {notice}
      <dl className="proto-facts">
        <dt>Session</dt>
        <dd>
          {w.session ? (
            <>
              {w.session.title}
              <span className="proto-faint">
                {" · "}
                {w.session.status === "working" ? "working" : w.session.tab ? "tab open" : "no tab"}
              </span>
            </>
          ) : (
            <span className="proto-faint">None</span>
          )}
        </dd>
        <dt>Uncommitted</dt>
        <dd className={w.uncommitted > 0 ? undefined : "proto-faint"}>
          {w.uncommitted > 0 ? plural(w.uncommitted, "file") : "Nothing"}
        </dd>
        <dt>Not in main</dt>
        <dd className={w.ahead > 0 ? undefined : "proto-faint"}>
          {w.ahead > 0 ? plural(w.ahead, "commit") : "Nothing"}
          {w.unpushed > 0 && (
            <span className="proto-faint"> · {w.unpushed} on no other branch</span>
          )}
        </dd>
        <dt>Activity</dt>
        <dd>{w.activity === "now" ? "Now" : `${w.activity} ago`}</dd>
      </dl>
      {w.pull && <PullSummary pull={w.pull} />}
      {w.issue && <IssueSummary issue={w.issue} />}
      {verdict !== "decide" && (
        <p className="proto-faint proto-small">
          {verdict === "inUse"
            ? `${reasonOf(w)}: it cannot be deleted now.`
            : "Deleting it loses nothing."}
        </p>
      )}
    </div>
  );
}

export function Split({
  model,
  above,
  listHead,
  notice,
  footer,
  corner,
  children,
}: {
  model: DialogModel;
  above?: ReactNode;
  listHead?: ReactNode;
  notice?: ReactNode;
  footer?: ReactNode;
  corner?: ReactNode;
  children: ReactNode;
}) {
  const loss = lossLine(model);
  const count = model.chosen.length;
  return (
    <Dialog
      open={model.open}
      onOpenChange={(open) => !open && model.close()}
      title="Worktrees"
      actions={
        <>
          {footer}
          <span className="wt-loss" role="status">
            {loss}
          </span>
          <Button variant="secondary" onClick={model.close}>
            Cancel
          </Button>
          <Button variant="danger" disabled={count === 0 || model.deleting} onClick={model.remove}>
            {model.deleting
              ? "Deleting…"
              : count === 0
                ? "Delete"
                : `Delete ${plural(count, "worktree")}`}
          </Button>
        </>
      }
    >
      <div className="wt-body">
        {above}
        <div className="proto-split">
          <div className="wt-column">
            {listHead}
            <div className="proto-split__list">{children}</div>
          </div>
          {model.detail && <Detail w={model.detail} notice={notice} />}
        </div>
        {corner}
      </div>
    </Dialog>
  );
}

export const Spinner = () => <Icon name="loader" size={14} />;
