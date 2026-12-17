import { useState } from "react"
import { ActionSheet } from "../core/components/action-sheet/action-sheet.tsx"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { ErrorMessage } from "../core/components/error-message/error-message.tsx"
import { type CoreMenuItem, Menu } from "../core/components/menu/menu.tsx"
import { Text } from "../core/components/text/text.tsx"
import { type MiniApp, type Model, SESSIONS, isBusy, isUp, stateLine } from "./model.ts"
import {
  AppIcon,
  FakePage,
  Output,
  Starting,
  StateDot,
  TrustBody,
  displayWords,
  editWords,
} from "./parts.tsx"
import type { Ctx, Variant } from "./stage.tsx"

const FULL_TRUST_HINT =
  "“Trust all changes”: every change to this project's plugins and mini-apps runs at once, including one that arrives with a git pull. Only for a project you control."

const lastError = (app: MiniApp) =>
  [...app.output].reverse().find((line) => /Error/.test(line)) ?? "Its process exited."

function TrustSheet({ app, ctx }: { app: MiniApp; ctx: Ctx }) {
  const trust = () => {
    ctx.model.trust(app.id)
    ctx.openApp(app.id)
  }
  return (
    <ActionSheet
      tone="attention"
      icon="triangle-alert"
      title={app.changed ? `“${app.name}” changed in this project` : `Run “${app.name}” from this project?`}
      hint={FULL_TRUST_HINT}
      actions={
        <>
          <Button variant="secondary" onClick={trust}>
            Trust this version
          </Button>
          <Button variant="primary" onClick={trust}>
            Trust all changes
          </Button>
        </>
      }
    >
      <TrustBody app={app} />
    </ActionSheet>
  )
}

function sessionItems(model: Model, app: MiniApp): ReadonlyArray<CoreMenuItem> {
  return [
    { heading: "Edit mode from a session's folder" },
    ...SESSIONS.map((session) => ({
      label: session.title,
      hint: session.folder,
      checked: app.editFrom === session.id,
      onSelect: () => {
        model.stop(app.id)
        setTimeout(() => model.start(app.id, session.id), 120)
      },
    })),
    ...(app.editFrom === null
      ? []
      : [
          "separator" as const,
          {
            label: "Leave edit mode",
            onSelect: () => {
              model.stop(app.id)
              setTimeout(() => model.start(app.id), 120)
            },
          },
        ]),
  ]
}


function appMenu(ctx: Ctx, app: MiniApp, showOutput: () => void): ReadonlyArray<CoreMenuItem> {
  const { model } = ctx
  const trusted = app.state !== "untrusted"
  return [
    { label: "Open", onSelect: () => ctx.openApp(app.id) },
    { label: "Open in its own window", onSelect: () => ctx.openApp(app.id), disabled: !trusted },
    "separator",
    isUp(app)
      ? { label: "Stop", onSelect: () => model.stop(app.id) }
      : { label: "Start", onSelect: () => model.start(app.id), disabled: !trusted },
    { label: "Restart", onSelect: () => model.restart(app.id), disabled: !isUp(app) && app.state !== "failed" },
    { label: "Show output", onSelect: showOutput },
    ...(app.scope === "project" && trusted ? ["separator" as const, ...sessionItems(model, app)] : []),
  ]
}

function groupsOf(model: Model) {
  return [
    { label: "This project", apps: model.apps.filter((a) => a.scope === "project") },
    { label: "Yours · ~/.ivin/apps", apps: model.apps.filter((a) => a.scope === "user") },
  ]
}

function OutputPanel({ app, onClose, onRestart }: { app: MiniApp; onClose: () => void; onRestart: () => void }) {
  return (
    <section className="proto-output-panel" aria-label={`${app.name} output`}>
      <header>
        <AppIcon app={app} size={16} />
        <Text size="sm" weight="medium">
          {app.name}
        </Text>
        <span className="proto-inline" data-tone={app.state}>
          <StateDot app={app} />
          <Text size="xs" tone={app.state === "failed" ? "danger" : "muted"}>
            {stateLine(app)}
          </Text>
        </span>
        <span className="proto-grow" />
        {(isUp(app) || app.state === "failed") && (
          <IconButton icon="restart" label="Restart" size="sm" onClick={onRestart} />
        )}
        <IconButton icon="x" label="Close output" size="sm" onClick={onClose} />
      </header>
      <Output app={app} grow />
    </section>
  )
}

// The mini-app's tab, shared by the three takes: the question and the failure show where the page would.
function AppTab({ app, ...ctx }: Ctx & { app: MiniApp }) {
  if (app.state === "untrusted")
    return (
      <div className="proto-center">
        <div className="proto-center__sheet">
          <TrustSheet app={app} ctx={ctx} />
        </div>
      </div>
    )
  if (isBusy(app)) return <Starting app={app} />
  if (app.state === "failed")
    return (
      <div className="proto-failed">
        <ErrorMessage
          message={`It exited ${app.restarts} times in a row, so ivin stopped restarting it.`}
          onRetry={() => ctx.model.restart(app.id)}
        />
        <Output app={app} grow />
      </div>
    )
  if (app.state === "stopped")
    return (
      <div className="proto-center">
        <Button variant="primary" onClick={() => ctx.model.start(app.id)}>
          Start {app.name}
        </Button>
      </div>
    )
  return <FakePage app={app} />
}

function useOutput(ctx: Ctx) {
  const [shown, setShown] = useState<string | null>(null)
  const panel = shown === null ? null : (
    <OutputPanel
      app={ctx.model.get(shown)}
      onClose={() => setShown(null)}
      onRestart={() => ctx.model.restart(shown)}
    />
  )
  return { show: setShown, panel }
}

function Status({ app }: { app: MiniApp }) {
  return (
    <span className="proto-inline" data-tone={app.state}>
      <StateDot app={app} />
      <Text
        size="xs"
        tone={app.state === "failed" ? "danger" : app.state === "untrusted" ? "attention" : "muted"}
      >
        {app.editFrom ? (editWords(app) ?? "") : stateLine(app)}
      </Text>
    </span>
  )
}

/* ---------- Cards: the launcher's grid, its questions and failures in the tab ---------- */

function CardsList(ctx: Ctx) {
  const output = useOutput(ctx)
  return (
    <div className="proto-with-panel">
      <div className="proto-launcher">
        {groupsOf(ctx.model).map((group) => (
          <section key={group.label}>
            <Text as="p" size="xs" tone="faint" weight="medium">
              {group.label}
            </Text>
            <div className="proto-grid">
              {group.apps.map((app) => (
                <article key={app.id} className="proto-tile" data-state={app.state}>
                  <button type="button" className="proto-tile__open" onClick={() => ctx.openApp(app.id)}>
                    <AppIcon app={app} size={32} />
                    <Text weight="semibold">{app.name}</Text>
                    <Text size="sm" tone="muted" lines={2}>
                      {app.description}
                    </Text>
                  </button>
                  <footer className="proto-tile__foot">
                    <Status app={app} />
                    {app.state === "failed" ? (
                      <Button size="sm" variant="ghost" onClick={() => output.show(app.id)}>
                        Output
                      </Button>
                    ) : (
                      <Text size="xs" tone="faint">
                        {displayWords(app)}
                      </Text>
                    )}
                  </footer>
                  <span className="proto-tile__menu">
                    <Menu
                      align="end"
                      trigger={<IconButton icon="ellipsis" label={`${app.name} actions`} size="sm" />}
                      items={appMenu(ctx, app, () => output.show(app.id))}
                    />
                  </span>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
      {output.panel}
    </div>
  )
}

/* ---------- Shelf: big icons, the state as a badge on each ---------- */

function ShelfList(ctx: Ctx) {
  const output = useOutput(ctx)
  return (
    <div className="proto-with-panel">
      <div className="proto-shelf">
        {groupsOf(ctx.model).map((group) => (
          <section key={group.label}>
            <Text as="p" size="xs" tone="faint" weight="medium">
              {group.label}
            </Text>
            <div className="proto-shelf__row">
              {group.apps.map((app) => (
                <div key={app.id} className="proto-shelf__item" data-state={app.state}>
                  <button
                    type="button"
                    className="proto-shelf__open"
                    title={app.description}
                    onClick={() => ctx.openApp(app.id)}
                  >
                    <span className="proto-shelf__icon">
                      <AppIcon app={app} size={56} />
                      <span className="proto-shelf__badge">
                        <StateDot app={app} />
                      </span>
                    </span>
                    <Text size="sm" weight="medium" truncate>
                      {app.name}
                    </Text>
                    <Text
                      size="xs"
                      tone={app.state === "failed" ? "danger" : app.state === "untrusted" ? "attention" : "faint"}
                      truncate
                    >
                      {app.editFrom
                        ? "Edit mode"
                        : app.state === "running"
                          ? `:${app.port}`
                          : app.state === "failed"
                            ? "Failed"
                            : app.state === "untrusted"
                              ? "Needs trust"
                              : stateLine(app)}
                    </Text>
                  </button>
                  <span className="proto-shelf__menu">
                    <Menu
                      align="end"
                      trigger={<IconButton icon="ellipsis" label={`${app.name} actions`} size="sm" />}
                      items={appMenu(ctx, app, () => output.show(app.id))}
                    />
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      {output.panel}
    </div>
  )
}

/* ---------- Preview: each card shows what the mini-app shows ---------- */

function PreviewBody({ app, ctx }: { app: MiniApp; ctx: Ctx }) {
  if (app.state === "running")
    return (
      <button type="button" className="proto-thumb" aria-label={`Open ${app.name}`} onClick={() => ctx.openApp(app.id)}>
        <span className="proto-thumb__page" aria-hidden="true">
          <FakePage app={app} />
        </span>
      </button>
    )
  if (isBusy(app)) return <Starting app={app} />
  if (app.state === "failed")
    return (
      <div className="proto-preview-failed">
        <div className="proto-tail">
          {app.output.filter((line) => !/^\s/.test(line)).slice(-3).map((line, index) => (
            <div key={index} data-error={/Error|exited/.test(line) || undefined}>
              {line}
            </div>
          ))}
        </div>
        <Button size="sm" variant="secondary" icon="restart" onClick={() => ctx.model.restart(app.id)}>
          Restart
        </Button>
      </div>
    )
  if (app.state === "untrusted") {
    const trust = () => {
      ctx.model.trust(app.id)
      ctx.openApp(app.id)
    }
    return (
      <div className="proto-preview-trust">
        <Text size="sm" weight="medium" tone="attention">
          {app.changed ? "Changed since you trusted it" : "Not trusted yet"}
        </Text>
        <Text size="xs" tone="muted">
          May ask ivin to {app.permissions.join(", ") || "nothing"}. Its process reads
          your files and the network like any program.
        </Text>
        <span className="proto-actions">
          <Button size="sm" variant="ghost" onClick={() => ctx.openApp(app.id)}>
            Review
          </Button>
          <Button size="sm" variant="secondary" onClick={trust}>
            Trust this version
          </Button>
        </span>
      </div>
    )
  }
  return (
    <div className="proto-preview-stopped">
      <Text size="sm" tone="faint">
        {app.display === "window" ? "Opens in its own window" : "Stopped"}
      </Text>
      <Button size="sm" variant="secondary" onClick={() => ctx.openApp(app.id)}>
        Open
      </Button>
    </div>
  )
}

function PreviewList(ctx: Ctx) {
  const output = useOutput(ctx)
  return (
    <div className="proto-with-panel">
      <div className="proto-launcher">
        {groupsOf(ctx.model).map((group) => (
          <section key={group.label}>
            <Text as="p" size="xs" tone="faint" weight="medium">
              {group.label}
            </Text>
            <div className="proto-grid proto-grid--wide">
              {group.apps.map((app) => (
                <article key={app.id} className="proto-tile proto-preview" data-state={app.state}>
                  <div className="proto-preview__body">
                    <PreviewBody app={app} ctx={ctx} />
                  </div>
                  <footer className="proto-preview__foot">
                    <AppIcon app={app} size={20} />
                    <span className="proto-preview__name">
                      <Text size="sm" weight="semibold" truncate>
                        {app.name}
                      </Text>
                      <Status app={app} />
                    </span>
                    <Menu
                      align="end"
                      trigger={<IconButton icon="ellipsis" label={`${app.name} actions`} size="sm" />}
                      items={appMenu(ctx, app, () => output.show(app.id))}
                    />
                  </footer>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
      {output.panel}
    </div>
  )
}

export const VARIANTS: ReadonlyArray<Variant> = [
  { name: "Cards", ListPage: CardsList, AppPage: AppTab },
  { name: "Shelf", ListPage: ShelfList, AppPage: AppTab },
  { name: "Preview", ListPage: PreviewList, AppPage: AppTab },
]
